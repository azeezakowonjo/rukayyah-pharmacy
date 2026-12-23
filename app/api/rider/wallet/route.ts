import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(req: NextRequest) {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('ruk_session')?.value;
  const role = cookieStore.get('ruk_role')?.value;
  const cookieRiderId = cookieStore.get('ruk_rider_id')?.value;

  if (!sessionToken || !role) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['RIDER', 'MANAGER'].includes(role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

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
