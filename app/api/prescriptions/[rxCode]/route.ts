import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

const ALLOWED_ROLES = new Set(['PHARMACIST', 'MANAGER']);
const ALLOWED_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED']);

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing Supabase service credentials.');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ rxCode: string }> }
) {
  const { rxCode } = await context.params;
  const cleanCode = decodeURIComponent(rxCode || '').trim();
  if (!cleanCode) {
    return NextResponse.json({ error: 'Missing rxCode.' }, { status: 400 });
  }

  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from('prescriptions')
    .select('id, rx_code, status, dispensed_order_ref')
    .eq('rx_code', cleanCode)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'Prescription not found.' }, { status: 404 });
  }

  return NextResponse.json(data);
}
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ rxCode: string }> }
) {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('ruk_session')?.value;
  const role = (cookieStore.get('ruk_role')?.value || '').toUpperCase();

  if (!sessionToken || !role) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(role)) {
    return NextResponse.json(
      { error: 'Forbidden: requires PHARMACIST or MANAGER role.' },
      { status: 403 }
    );
  }

  const { rxCode } = await context.params;
  const cleanCode = decodeURIComponent(rxCode || '').trim();
  if (!cleanCode) {
    return NextResponse.json({ error: 'Missing rxCode.' }, { status: 400 });
  }

  let body: { status?: string; notes?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const nextStatus = String(body.status || '').trim().toUpperCase();
  if (!ALLOWED_STATUSES.has(nextStatus)) {
    return NextResponse.json(
      { error: 'Invalid status. Use PENDING, APPROVED, or REJECTED.' },
      { status: 400 }
    );
  }

  const supabase = getServiceClient();
  const updatePayload: Record<string, string> = {
    status: nextStatus,
    reviewed_at: new Date().toISOString(),
    reviewed_by_role: role,
  };
  if (typeof body.notes === 'string') {
    updatePayload.pharmacist_notes = body.notes.trim();
  }

  const { data, error } = await supabase
    .from('prescriptions')
    .update(updatePayload)
    .eq('rx_code', cleanCode)
    .select('*')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'Prescription not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, prescription: data });
}
