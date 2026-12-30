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

export async function GET(req: NextRequest) {
  const reference = String(
    req.nextUrl.searchParams.get('reference') ||
      req.nextUrl.searchParams.get('trxref') ||
      ''
  ).trim();

  if (!reference) {
    return NextResponse.json({ ok: false, error: 'Missing payment reference.' }, { status: 400 });
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json({ ok: false, error: 'PAYSTACK_SECRET_KEY is not configured.' }, { status: 500 });
  }

  try {
    const paystackRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        cache: 'no-store',
      }
    );

    const payload = await paystackRes.json();
    const txStatus = payload?.data?.status;

    if (!paystackRes.ok || !payload?.status || txStatus !== 'success') {
      return NextResponse.json(
        {
          ok: false,
          status: txStatus || 'FAILED',
          error: payload?.message || 'Paystack transaction not successful.',
        },
        { status: 409 }
      );
    }

    const supabase = getServiceClient();
    const txMeta = (payload?.data?.metadata ?? {}) as Record<string, unknown>;
    const orderRefCandidate = String(
      txMeta.order_ref || txMeta.orderRef || payload?.data?.order_ref || ''
    ).trim();

    let { data: order, error: updateErr } = await supabase
      .from('orders')
      .update({
        payment_status: 'PAID',
        paid_at: new Date().toISOString(),
      })
      .eq('payment_reference', reference)
      .select('id, order_ref, payment_status, fulfilment_status, total_amount, rx_code, prescription_id')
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
        .select('id, order_ref, payment_status, fulfilment_status, total_amount, rx_code, prescription_id')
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

    let rxFinalized: unknown = null;
    if (order?.id) {
      let rxCodeToFinalize = String(order.rx_code || '').trim();
      if (!rxCodeToFinalize && order.prescription_id) {
        const { data: rxRow } = await supabase
          .from('prescriptions')
          .select('rx_code')
          .eq('id', order.prescription_id)
          .maybeSingle();
        rxCodeToFinalize = String(rxRow?.rx_code || '').trim();
      }
      if (rxCodeToFinalize && order.order_ref) {
        const { data: rxData, error: rxErr } = await supabase.rpc('finalize_prescription_dispensed', {
          p_rx_code: rxCodeToFinalize,
          p_order_ref: order.order_ref,
        });
        rxFinalized = rxErr ? { error: rxErr.message } : rxData;
      }
    }

    return NextResponse.json({
      ok: true,
      status: txStatus,
      rx: rxFinalized,
      reference,
      order,
      stock: stockResult,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Verification error.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

