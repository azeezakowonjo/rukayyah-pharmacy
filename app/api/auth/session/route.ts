import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { normalizeRole, signSessionValue, verifySessionValue } from '@/lib/authz';

const ALLOWED_SESSION_ROLES = ['MANAGER', 'PHARMACIST', 'RIDER', 'STAFF'];

export async function GET() {
  const cookieStore = await cookies();
  const sessionToken = verifySessionValue(cookieStore.get('ruk_session')?.value) || '';
  const rawRole = cookieStore.get('ruk_role')?.value;
  const role = normalizeRole(verifySessionValue(rawRole));
  const rawRider = cookieStore.get('ruk_rider_id')?.value;
  const riderId = verifySessionValue(rawRider) || null;

  if (!sessionToken || !role) {
    return NextResponse.json({ authenticated: false, role: null, riderId: null }, { status: 200 });
  }

  return NextResponse.json({ authenticated: true, role, riderId }, { status: 200 });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const rawRole = String(body?.role || 'MANAGER').toUpperCase();
  const role = rawRole === 'SALES' ? 'STAFF' : rawRole;
  const riderId = body?.rider_id ? String(body.rider_id) : body?.riderId ? String(body.riderId) : '';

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

  res.cookies.set('ruk_session', signSessionValue(crypto.randomUUID()), opts);
  res.cookies.set('ruk_role', signSessionValue(role), opts);
  if (riderId) {
    res.cookies.set('ruk_rider_id', signSessionValue(riderId), opts);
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
