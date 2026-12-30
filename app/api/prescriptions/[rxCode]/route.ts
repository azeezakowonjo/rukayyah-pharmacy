import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, requireRoles } from '@/lib/authz';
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
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const role = auth.role;
  const denied = requireRoles(auth, ['PHARMACIST', 'MANAGER'], 'Forbidden: requires PHARMACIST or MANAGER role.');
  if (denied) return denied;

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

  let linkedOrderId: string | null = null;

  if (nextStatus === 'APPROVED') {
    const orderRef = String(data.dispensed_order_ref || '').trim();

    if (orderRef) {
      const { data: existingOrder } = await supabase
        .from('orders')
        .select('id, prescription_id, rider_id')
        .or(`order_ref.eq.${orderRef},id.eq.${orderRef}`)
        .maybeSingle();

      if (existingOrder) {
        linkedOrderId = existingOrder.id;
        const patchFields: Record<string, string> = {};
        if (!existingOrder.prescription_id && data.id) {
          patchFields.prescription_id = data.id;
        }
        patchFields.rx_code = data.rx_code || cleanCode;
        patchFields.rx_status = 'APPROVED';
        if (Object.keys(patchFields).length > 0) {
          await supabase
            .from('orders')
            .update(patchFields)
            .eq('id', existingOrder.id);
        }
      }
    }
  }

  return NextResponse.json({ ok: true, prescription: data, linked_order_id: linkedOrderId });
}

