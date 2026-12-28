import { NextResponse } from 'next/server';

export async function POST() {
  const cookieOpts = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  };
  const res = NextResponse.json({ ok: true });
  res.cookies.set('ruk_session', '', cookieOpts);
  res.cookies.set('ruk_role', '', cookieOpts);
  res.cookies.set('ruk_rider_id', '', cookieOpts);
  return res;
}