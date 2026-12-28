import { NextResponse } from 'next/server';
import { signSessionValue } from '@/lib/authz';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string; password?: string };
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const allowedEmails = (process.env.REMOTE_PHARMACIST_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    let verifiedEmail: string | null = null;
    const role = 'PHARMACIST';

    if (supabaseUrl && anonKey) {
      const authRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
      if (authRes.ok) {
        const authData = (await authRes.json()) as {
          user?: {
            email?: string;
            app_metadata?: Record<string, unknown>;
            user_metadata?: Record<string, unknown>;
          };
        };
        const authedEmail = String(authData.user?.email || '').toLowerCase();
        const metaRole = String(
          authData.user?.app_metadata?.role ?? authData.user?.user_metadata?.role ?? ''
        ).toUpperCase();
        const isAllowListed = allowedEmails.length === 0 || allowedEmails.includes(authedEmail);
        if (
          authedEmail &&
          (metaRole === 'PHARMACIST' || metaRole === 'SUPERINTENDENT_PHARMACIST' || isAllowListed)
        ) {
          verifiedEmail = authedEmail;
        }
      }
    }

    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Invalid pharmacist credentials or role.' }, { status: 401 });
    }

    const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 12;
    const sessionPayload = `rx:${verifiedEmail}:${exp}`;
    const cookieOpts = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    };

    const res = NextResponse.json({ email: verifiedEmail, role });
    res.cookies.set('ruk_session', signSessionValue(sessionPayload), cookieOpts);
    res.cookies.set('ruk_role', signSessionValue(role), cookieOpts);
    res.cookies.set('ruk_rider_id', '', { ...cookieOpts, maxAge: 0 });
    return res;
  } catch {
    return NextResponse.json({ error: 'Sign-in failed.' }, { status: 500 });
  }
}