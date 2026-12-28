import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, requireRoles, type AppRole } from '@/lib/authz';

const CREATABLE_ROLES = new Set<AppRole>(['MANAGER', 'PHARMACIST', 'STAFF']);

export async function POST(req: NextRequest) {
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;

  const denied = requireRoles(auth, ['MANAGER'], 'Forbidden: requires MANAGER role.');
  if (denied) return denied;

  let body: { email?: string; password?: string; role?: string; fullName?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const fullName = String(body.fullName || '').trim();
  const role = String(body.role || 'MANAGER').trim().toUpperCase() as AppRole;

  if (!email || !email.includes('@')) {
    return NextResponse.json({ error: 'Valid email is required.' }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: 'Password must be at least 8 characters.' }, { status: 400 });
  }
  if (!CREATABLE_ROLES.has(role)) {
    return NextResponse.json({ error: 'Invalid role. Use MANAGER, PHARMACIST, or STAFF.' }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: 'Server missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 500 }
    );
  }

  const createRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      app_metadata: { role },
      user_metadata: fullName ? { full_name: fullName, role } : { role },
    }),
  });

  const data = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    email?: string;
    msg?: string;
    error_description?: string;
    message?: string;
  };

  if (!createRes.ok) {
    return NextResponse.json(
      { error: data.msg || data.error_description || data.message || 'Failed to create user.' },
      { status: createRes.status }
    );
  }

  return NextResponse.json(
    { ok: true, id: data.id, email: data.email ?? email, role },
    { status: 201 }
  );
}