import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
  }
  const { data, error } = await supabase.from('orders').select('*').limit(50);
  if (error) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 500 });
  }
  return NextResponse.json({ orders: data });
}

export async function POST(req: NextRequest) {
  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
  }

  const body = await req.json();
  const { order, items } = body ?? {};
  if (!order || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: 'Order and items are required.' }, { status: 400 });
  }

  const { data: createdOrder, error: orderErr } = await supabase
    .from('orders')
    .insert(order)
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

  const itemRows = items.map((item: Record<string, unknown>) => ({
    ...item,
    order_id: createdOrder.id,
  }));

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
    .update({ payment_status: 'PAID', payment_reference: `SIM-${orderRef}` })
    .eq('id', createdOrder.id);

  for (const item of items as Array<{ product_id: string; quantity: number; current_stock?: number }>) {
    if (typeof item.current_stock === 'number') {
      const nextStock = Math.max(0, item.current_stock - Number(item.quantity || 0));
      await supabase.from('products').update({ stock_qty: nextStock }).eq('id', item.product_id);
    }
  }

  return NextResponse.json({ order: createdOrder }, { status: 201 });
}
