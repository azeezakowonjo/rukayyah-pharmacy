import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export type AppRole = 'MANAGER' | 'PHARMACIST' | 'STAFF' | 'RIDER';

export interface AuthContext {
  sessionToken: string;
  role: AppRole;
  riderId?: string;
}

const VALID_ROLES = new Set<AppRole>(['MANAGER', 'PHARMACIST', 'STAFF', 'RIDER']);

export function normalizeRole(raw?: string | null): AppRole | null {
  const upper = String(raw || '').trim().toUpperCase();
  return VALID_ROLES.has(upper as AppRole) ? (upper as AppRole) : null;
}

export async function getAuthContext(): Promise<AuthContext | NextResponse> {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('ruk_session')?.value?.trim() || '';
  const role = normalizeRole(cookieStore.get('ruk_role')?.value);
  const riderId = cookieStore.get('ruk_rider_id')?.value?.trim() || undefined;

  if (!sessionToken || !role) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return { sessionToken, role, riderId };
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
