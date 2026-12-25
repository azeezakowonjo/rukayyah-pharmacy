import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing Supabase service credentials.');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function POST(req: NextRequest) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json({ ok: false, error: 'PAYSTACK_SECRET_KEY missing.' }, { status: 500 });
  }

  const signature = req.headers.get('x-paystack-signature') || '';
  const rawBody = await req.text();
  const expected = crypto.createHmac('sha512', secretKey).update(rawBody).digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return NextResponse.json({ ok: false, error: 'Invalid webhook signature.' }, { status: 401 });
  }

  let event: {
    event?: string;
    data?: {
      reference?: string;
      status?: string;
      order_ref?: string;
      metadata?: Record<string, unknown>;
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const reference = String(event?.data?.reference || '').trim();
  if (event?.event !== 'charge.success' || event?.data?.status !== 'success' || !reference) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const meta = event?.data?.metadata ?? {};
  const orderRefCandidate = String(
    meta.order_ref || meta.orderRef || event?.data?.order_ref || ''
  ).trim();

  const supabase = getServiceClient();
  let { data: order, error: updateErr } = await supabase
    .from('orders')
    .update({
      payment_status: 'PAID',
      paid_at: new Date().toISOString(),
    })
    .eq('payment_reference', reference)
    .select('id, order_ref, payment_status')
    .maybeSingle();

  if (!order && !updateErr && orderRefCandidate) {
    const fallback = await supabase
      .from('orders')
      .update({
        payment_status: 'PAID',
        payment_reference: reference,
        paid_at: new Date().toISOString(),
      })
      .eq('order_ref', orderRefCandidate)
      .select('id, order_ref, payment_status')
      .maybeSingle();
    order = fallback.data;
    updateErr = fallback.error;
  }

  if (updateErr) {
    return NextResponse.json({ ok: false, error: updateErr.message }, { status: 500 });
  }

  let stockResult: unknown = null;
  if (order?.id) {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('deduct_order_stock_once', {
      p_order_id: order.id,
    });
    stockResult = rpcErr ? { error: rpcErr.message } : rpcData;
  }

  return NextResponse.json({ ok: true, reference, order, stock: stockResult });
}
