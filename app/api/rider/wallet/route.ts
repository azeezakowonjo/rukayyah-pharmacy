import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, requireRoles } from '@/lib/authz';
import { createClient } from '@supabase/supabase-js';

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(req: NextRequest) {
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const denied = requireRoles(auth, ['MANAGER', 'RIDER'], 'Forbidden: wallet access requires MANAGER or RIDER role.');
  if (denied) return denied;
  const role = auth.role;
  const cookieRiderId = auth.riderId;
  const requestedRiderId = req.nextUrl.searchParams.get('riderId');
  const riderId = role === 'MANAGER' && requestedRiderId ? requestedRiderId : cookieRiderId;
  if (!riderId) {
    return NextResponse.json({ error: 'Rider ID is required.' }, { status: 400 });
  }

  const supabase = getServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
  }

  const { data, error } = await supabase
    .from('rider_wallet_entries')
    .select('id, order_id, entry_type, status, amount, notes, created_at')
    .eq('rider_id', riderId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 500 });
  }

  const balances = { AVAILABLE: 0, PENDING: 0, SETTLED: 0 };
  for (const row of data ?? []) {
    const status = (row.status as keyof typeof balances) || 'AVAILABLE';
    balances[status] = Number((balances[status] + Number(row.amount || 0)).toFixed(2));
  }

  return NextResponse.json({ rider_id: riderId, balances, entries: data ?? [] });
}
