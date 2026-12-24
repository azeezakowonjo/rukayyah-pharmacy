import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

const ALLOWED_POS_ROLES = new Set(['MANAGER', 'PHARMACIST', 'CASHIER']);

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('ruk_session')?.value;
  const role = cookieStore.get('ruk_role')?.value;

  if (!sessionToken || !role) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_POS_ROLES.has(role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
  }

  const payload = await req.json().catch(() => null);
  if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) {
    return NextResponse.json({ error: 'POS items are required.' }, { status: 400 });
  }

  const orderRef = String(payload.order_ref || `POS-${Date.now()}`);
  const customerName = String(payload.customer_name || 'Walk-in POS');
  const customerPhone = String(payload.customer_phone || 'POS-COUNTER');
  const deliveryAddress = String(
    payload.delivery_address || '8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria'
  );
  const paymentGateway = String(payload.payment_gateway || 'POS_TERMINAL_TRANSFER');
  const paymentReference = String(
    payload.payment_reference || `CASHIER-${role}-${Date.now()}`
  );
  const pharmacistSignoff = String(
    payload.pharmacist_signoff || payload.pharmacist_ref || 'Supervised'
  );

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc('commit_pos_order', {
    p_customer_name: customerName,
    p_customer_phone: customerPhone,
    p_delivery_address: deliveryAddress,
    p_items: payload.items,
    p_order_ref: orderRef,
    p_payment_gateway: paymentGateway,
    p_payment_reference: paymentReference,
    p_pharmacist_signoff: pharmacistSignoff,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details, hint: error.hint },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, result: data }, { status: 201 });
}
