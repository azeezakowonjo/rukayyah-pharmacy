import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import crypto from 'crypto';

export type AppRole = 'MANAGER' | 'PHARMACIST' | 'STAFF' | 'RIDER';

export interface AuthContext {
  sessionToken: string;
  role: AppRole;
  riderId?: string;
}

const VALID_ROLES = new Set<AppRole>(['MANAGER', 'PHARMACIST', 'STAFF', 'RIDER']);

function getSigningSecret(): string | null {
  return (
    process.env.RUK_SESSION_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    null
  );
}

export function signSessionValue(payload: string): string {
  const secret = getSigningSecret();
  if (!secret) return payload;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionValue(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const secret = getSigningSecret();
  if (!secret) return trimmed;

  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0) return null;

  const payload = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;

  return payload;
}

export function normalizeRole(raw?: string | null): AppRole | null {
  const upper = String(raw || '').trim().toUpperCase();
  return VALID_ROLES.has(upper as AppRole) ? (upper as AppRole) : null;
}

export async function getAuthContext(): Promise<AuthContext | NextResponse> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get('ruk_session')?.value;
  const rawRole = cookieStore.get('ruk_role')?.value;
  const rawRider = cookieStore.get('ruk_rider_id')?.value;

  const sessionToken = verifySessionValue(rawToken);
  const role = normalizeRole(verifySessionValue(rawRole) ?? rawRole);
  const riderId = rawRider ? (verifySessionValue(rawRider) ?? rawRider.trim()) : undefined;

  if (!sessionToken || !role) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return { sessionToken, role, riderId: riderId || undefined };
}

export function requireRoles(
  auth: AuthContext,
  allowed: AppRole[],
  message = 'Forbidden'
): NextResponse | null {
  if (!allowed.includes(auth.role)) {
    return NextResponse.json({ error: message }, { status: 403 });
  }
  return null;
}

export function stripFinancialFields<T extends Record<string, unknown>>(row: T) {
  const {
    subtotal_amount: _sub,
    delivery_fee: _fee,
    total_amount: _tot,
    payment_reference: _ref,
    paid_at: _paid,
    cost_price: _cost,
    unit_cost_price: _ucost,
    profit_margin: _margin,
    ...safe
  } = row;
  return safe;
}