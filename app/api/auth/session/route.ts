import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { normalizeRole } from '@/lib/authz';

const ALLOWED_SESSION_ROLES = ['MANAGER', 'PHARMACIST', 'RIDER', 'SALES', 'STAFF'];

export async function GET() {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('ruk_session')?.value?.trim() || '';
  const role = normalizeRole(cookieStore.get('ruk_role')?.value);
  const riderId = cookieStore.get('ruk_rider_id')?.value?.trim() || null;

  if (!sessionToken || !role) {
    return NextResponse.json({ authenticated: false, role: null, riderId: null }, { status: 200 });
  }

  return NextResponse.json({ authenticated: true, role, riderId }, { status: 200 });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const role = String(body?.role || 'MANAGER').toUpperCase();
  const riderId = body?.rider_id ? String(body.rider_id) : '';

  if (!ALLOWED_SESSION_ROLES.includes(role)) {
    return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
  }

  const res = NextResponse.json({ ok: true, role });
  const opts = {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
  };

  res.cookies.set('ruk_session', 'local-dev-session', opts);
  res.cookies.set('ruk_role', role, opts);
  if (riderId) {
    res.cookies.set('ruk_rider_id', riderId, opts);
  }
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  for (const name of ['ruk_session', 'ruk_role', 'ruk_rider_id']) {
    res.cookies.set(name, '', { maxAge: 0, path: '/' });
  }
  return res;
}
