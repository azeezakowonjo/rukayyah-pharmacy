import { getAuthContext, requireRoles } from '@/lib/authz';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function GET() {
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const denied = requireRoles(auth, ['MANAGER'], 'Forbidden: MANAGER role required.');
  if (denied) return denied;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase
    .from('manager_daily_riders_due')
    .select('*')
    .order('due_date', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 500 });
  }

  return NextResponse.json({ report: data ?? [] });
}
