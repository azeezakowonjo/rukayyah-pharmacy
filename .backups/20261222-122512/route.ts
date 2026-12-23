import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function sanitizeOrder(row: Record<string, unknown>, role: string) {
  if (role === 'MANAGER') return row;
  const {
    unit_cost_price: _c,
    cogs_total: _g,
    gross_margin: _m,
    gateway_fee: _f,
    net_settlement: _s,
    ...safe
  } = row;
  return safe;
}

export async function GET() {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('ruk_session')?.value;
  const role = cookieStore.get('ruk_role')?.value;
  const riderId = cookieStore.get('ruk_rider_id')?.value;

  if (!sessionToken || !role) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['MANAGER', 'PHARMACIST', 'RIDER', 'SALES'].includes(role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
  }

  let query = supabase.from('orders').select('*').limit(50);

  if (role === 'RIDER') {
    if (!riderId) {
      return NextResponse.json({ orders: [] });
    }
    query = query
      .eq('rider_id', riderId)
      .eq('payment_status', 'PAID')
      .neq('fulfilment_status', 'DELIVERED');
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 500 });
  }

  const orders = (data ?? []).map((row) => sanitizeOrder(row as Record<string, unknown>, role));
  return NextResponse.json({ orders });
}

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const role = cookieStore.get('ruk_role')?.value;
  const sessionToken = cookieStore.get('ruk_session')?.value;

  // Allow authenticated staff (SALES, MANAGER) or public checkout if no staff cookie is set;
  // block RIDER and PHARMACIST from creating orders.
  if (sessionToken && role && ['RIDER', 'PHARMACIST'].includes(role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
  }

  const body = await req.json();
  const { order, items } = body ?? {};
  if (!order || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: 'Order and items are required.' }, { status: 400 });
  }

  const paymentRef = String(order.payment_reference || '').trim();
  if (paymentRef) {
    const { data: dup } = await supabase
      .from('orders')
      .select('id, order_ref')
      .eq('payment_reference', paymentRef)
      .maybeSingle();
    if (dup) {
      return NextResponse.json(
        { error: 'Duplicate payment reference.', order_ref: dup.order_ref },
        { status: 409 }
      );
    }
  }

  const safeOrderPayload = {
    ...order,
    payment_status: 'PAID',
  };

  const { data: createdOrder, error: orderErr } = await supabase
    .from('orders')
    .insert(safeOrderPayload)
    .select()
    .single();

  if (orderErr || !createdOrder) {
    return NextResponse.json(
      {
        error: orderErr?.message || 'Could not create order.',
        code: orderErr?.code,
        details: orderErr?.details,
        hint: orderErr?.hint,
      },
      { status: 500 }
    );
  }

  const itemRows = items.map((item: Record<string, unknown>) => {
    const { current_stock: _ignoredStock, ...restItem } = item;
    return {
      ...restItem,
      order_id: createdOrder.id,
    };
  });

  const { error: itemsErr } = await supabase.from('order_items').insert(itemRows);
  if (itemsErr) {
    return NextResponse.json(
      { error: itemsErr.message, code: itemsErr.code },
      { status: 500 }
    );
  }

  const orderRef = String(createdOrder.order_ref || order.order_ref || '');
  await supabase
    .from('orders')
    .update({ payment_status: 'PAID', payment_reference: paymentRef || `SIM-${orderRef}` })
    .eq('id', createdOrder.id);

  for (const item of items as Array<{ product_id: string; quantity: number; current_stock?: number }>) {
    if (typeof item.current_stock === 'number') {
      const nextStock = Math.max(0, item.current_stock - Number(item.quantity || 0));
      await supabase.from('products').update({ stock_qty: nextStock }).eq('id', item.product_id);
    }
  }

  const orderForCaller = sanitizeOrder(
    createdOrder as Record<string, unknown>,
    role || 'CUSTOMER'
  );
  return NextResponse.json({ order: orderForCaller, itemsCount: itemRows.length }, { status: 201 });
}
