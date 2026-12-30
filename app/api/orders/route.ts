import { getAuthContext, stripFinancialFields } from '@/lib/authz';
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
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;

  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
  }

  let query = supabase.from('orders').select('*').limit(50);
  if (auth.role === 'RIDER') {
    if (!auth.riderId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    query = query.eq('rider_id', auth.riderId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 500 });
  }

  const rows = Array.isArray(data) ? data : [];
  if (auth.role === 'PHARMACIST') {
    return NextResponse.json({
      orders: rows.map((row) => stripFinancialFields(row as Record<string, unknown>)),
    });
  }

  if (auth.role === 'RIDER') {
    return NextResponse.json({
      orders: rows.map((row) => {
        const stripped = stripFinancialFields(row as Record<string, unknown>);
        const { total_amount: _t, ...safeForRider } = stripped;
        return safeForRider;
      }),
    });
  }

  return NextResponse.json({ orders: rows });
}

export async function POST(req: NextRequest) {
try {
const supabase = getAdminClient();
if (!supabase) {
  return NextResponse.json({ error: 'Missing Supabase server env' }, { status: 500 });
}

const body = await req.json().catch(() => null);
const order = body?.order;
const items = Array.isArray(body?.items) ? body.items : [];

if (!order || typeof order !== 'object' || items.length === 0) {
  return NextResponse.json({ error: 'Order and items are required.' }, { status: 400 });
}

const orderRef = String(order.order_ref || `RUK-${Date.now()}`);
const channel = String(order.channel || 'WEB').toUpperCase();
const rawPaymentRef = String(order.payment_reference || '').trim();
const upperPaymentRef = rawPaymentRef.toUpperCase();

if (rawPaymentRef) {
  const { data: dup } = await supabase
    .from('orders')
    .select('id, order_ref')
    .eq('payment_reference', rawPaymentRef)
    .maybeSingle();

  if (dup) {
    return NextResponse.json(
      { error: 'Duplicate payment reference.', order_ref: dup.order_ref },
      { status: 409 }
    );
  }
}

const isObviouslyUnverified =
  !rawPaymentRef ||
  upperPaymentRef.startsWith('SIM-') ||
  upperPaymentRef.startsWith('UNVERIFIED-') ||
  upperPaymentRef.startsWith('PAY-FAKE') ||
  upperPaymentRef.startsWith('FAKE-') ||
  upperPaymentRef.startsWith('TEST-');

const initialPaymentRef =
  channel === 'WEB' && isObviouslyUnverified
    ? `UNVERIFIED-${orderRef}`
    : rawPaymentRef;

const { payment_status: _ignoredStatus, ...orderWithoutClientStatus } = order;
const safeOrderPayload = {
  ...orderWithoutClientStatus,
  order_ref: orderRef,
  channel,
  payment_reference: initialPaymentRef,
  payment_status: 'PENDING_PAYMENT',
  stock_deducted: false,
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
    { status: 400 }
  );
}

const itemRows = items.map((item: Record<string, unknown>) => {
  const quantity = Number(item.quantity ?? 1);
  const unitRetailPrice = Number(
    item.unit_retail_price ?? item.unit_price ?? item.price ?? 0
  );
  const unitCostPrice = Number(item.unit_cost_price ?? unitRetailPrice);
  const coldChainFee = Number(item.cold_chain_fee ?? 0);
  const lineTotal = Number(
    item.line_total ?? quantity * unitRetailPrice + coldChainFee
  );

  return {
    order_id: createdOrder.id,
    product_id: String(item.product_id),
    quantity,
    unit_cost_price: unitCostPrice,
    unit_retail_price: unitRetailPrice,
    cold_chain_fee: coldChainFee,
  };
});

const { error: itemsErr } = await supabase.from('order_items').insert(itemRows);
if (itemsErr) {
  await supabase.from('orders').delete().eq('id', createdOrder.id);
  return NextResponse.json(
    { error: itemsErr.message, code: itemsErr.code },
    { status: 400 }
  );
}

const rawOrder = (order && typeof order === 'object' ? order : {}) as Record<string, unknown>;
const rxCode = String(
  rawOrder.rx_code ?? rawOrder.prescription_code ?? ''
).trim().toUpperCase();

if (rxCode) {
  const orderRef = String(
    (createdOrder as Record<string, unknown>).order_ref ??
      rawOrder.order_ref ??
      createdOrder.id
  );
  const customerPhone = String(
    (createdOrder as Record<string, unknown>).customer_phone ??
      rawOrder.customer_phone ??
      ''
  ).trim() || null;

  const { data: existingRx } = await supabase
    .from('prescriptions')
    .select('id, status, dispensed_order_ref')
    .eq('rx_code', rxCode)
    .maybeSingle();

  const alreadyLinkedToThisOrder =
    existingRx?.status === 'APPROVED' &&
    String(existingRx.dispensed_order_ref || '').trim() === orderRef;

  if (!alreadyLinkedToThisOrder) {
    const { data: claimedRx, error: rxError } = await supabase.rpc('reserve_prescription_code', {
      p_rx_code: rxCode,
      p_order_ref: orderRef,
      p_customer_phone: customerPhone,
    });

    if (rxError || !Array.isArray(claimedRx) || claimedRx.length === 0) {
      await supabase.from('order_items').delete().eq('order_id', createdOrder.id);
      await supabase.from('orders').delete().eq('id', createdOrder.id);
      return NextResponse.json(
        {
          error:
            rxError?.message ||
            'Prescription code is invalid, not APPROVED, expired, phone-mismatched, or already used on another order.',
          code: rxError?.code ?? 'RX_CLAIM_CONFLICT',
          rx_code: rxCode,
        },
        { status: 409 }
      );
    }
  }
}

return NextResponse.json(
  {
    ok: true,
    order: createdOrder,
    stockDeducted: false,
  },
  { status: 201 }
);
} catch (err) {
const message = err instanceof Error ? err.message : 'Unexpected order error';
return NextResponse.json({ error: message }, { status: 500 });
}
}



