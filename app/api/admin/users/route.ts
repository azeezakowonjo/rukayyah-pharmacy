import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getAuthContext, requireRoles } from '@/lib/authz';

const STAFF_ROLES = [
  'MANAGER',
  'SUPERINTENDENT_PHARMACIST',
  'REMOTE_PHARMACIST',
  'CASHIER',
  'RIDER',
] as const;

type StaffRole = (typeof STAFF_ROLES)[number];

function mapSessionRole(staffRole: StaffRole): 'MANAGER' | 'PHARMACIST' | 'STAFF' | 'RIDER' {
  if (staffRole === 'MANAGER') return 'MANAGER';
  if (staffRole === 'SUPERINTENDENT_PHARMACIST' || staffRole === 'REMOTE_PHARMACIST') return 'PHARMACIST';
  if (staffRole === 'CASHIER') return 'STAFF';
  return 'RIDER';
}

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function GET() {
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const denied = requireRoles(auth, ['MANAGER'], 'Forbidden: Manager role required.');
  if (denied) return denied;

  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });

  const { data, error } = await admin
    .from('staff_profiles')
    .select('id,email,full_name,staff_role,session_role,pcn_license,rider_code,phone,is_active,created_at')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ users: data ?? [] }, { status: 200 });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const denied = requireRoles(auth, ['MANAGER'], 'Forbidden: Only MANAGER can provision staff accounts.');
  if (denied) return denied;

  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });

  const body = await req.json().catch(() => null);
  const email = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');
  const fullName = String(body?.full_name || '').trim();
  const staffRole = String(body?.staff_role || '').trim().toUpperCase() as StaffRole;
  const pcnLicense = body?.pcn_license ? String(body.pcn_license).trim() : null;
  const riderCode = body?.rider_code ? String(body.rider_code).trim() : null;
  const phone = body?.phone ? String(body.phone).trim() : null;

  if (!email || !fullName || password.length < 8) {
    return NextResponse.json(
      { error: 'Full name, valid email, and password (min 8 chars) are required.' },
      { status: 400 }
    );
  }
  if (!STAFF_ROLES.includes(staffRole)) {
    return NextResponse.json({ error: 'Invalid staff_role.' }, { status: 400 });
  }

  const sessionRole = mapSessionRole(staffRole);

  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role: sessionRole, staff_role: staffRole },
    user_metadata: { full_name: fullName, role: sessionRole, staff_role: staffRole },
  });

  if (authErr || !created.user) {
    return NextResponse.json({ error: authErr?.message || 'Failed to create auth user.' }, { status: 400 });
  }

  const { data: profile, error: dbErr } = await admin
    .from('staff_profiles')
    .insert({
      auth_user_id: created.user.id,
      email,
      full_name: fullName,
      staff_role: staffRole,
      session_role: sessionRole,
      pcn_license: pcnLicense,
      rider_code: riderCode,
      phone,
      is_active: true,
    })
    .select('id,email,full_name,staff_role,session_role,pcn_license,rider_code,phone,is_active,created_at')
    .single();

  if (dbErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return NextResponse.json({ error: dbErr.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, user: profile }, { status: 201 });
}