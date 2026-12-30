import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function POST(req: Request) {
  try {
    const { email, amountNgn, orderId } = await req.json();
    if (!email || !amountNgn || Number(amountNgn) <= 0) {
      return NextResponse.json({ error: 'Valid email and amountNgn are required' }, { status: 400 });
    }

    const supabase = getServiceClient();
    if (orderId && supabase) {
      const { data: order, error: orderErr } = await supabase
        .from('orders')
        .select('id, prescription_id, rx_code, customer_phone')
        .eq('id', orderId)
        .single();
      if (orderErr || !order) {
        return NextResponse.json({ error: 'Order not found for payment initialization' }, { status: 404 });
      }

      const { data: items } = await supabase
        .from('order_items')
        .select('product_id')
        .eq('order_id', orderId);

      const productIds = (items || []).map((i) => i.product_id).filter(Boolean);
      if (productIds.length > 0) {
        const { data: products } = await supabase
          .from('products')
          .select('id, requires_prescription')
          .in('id', productIds);

        const pomIds = (products || []).filter((p) => Boolean(p.requires_prescription)).map((p) => p.id);
        if (pomIds.length > 0) {
          let rxOk = false;
          if (order.prescription_id || order.rx_code) {
            const q = supabase.from('prescriptions').select('id, status, bound_product_ids, reserved_order_ref, dispensed_order_ref');
            const { data: rx } = order.prescription_id
              ? await q.eq('id', order.prescription_id).maybeSingle()
              : await q.eq('rx_code', String(order.rx_code).trim().toUpperCase()).maybeSingle();

            const bound = Array.isArray(rx?.bound_product_ids) ? rx.bound_product_ids : [];
            const coversAll = bound.length === 0 || pomIds.every((id) => bound.includes(id));
            const reservedMatch =
              !rx?.reserved_order_ref ||
              String(rx.reserved_order_ref).trim() === String(order.id).trim();
            const notDispensed = !rx?.dispensed_order_ref;
            rxOk = Boolean(rx && rx.status === 'APPROVED' && coversAll && reservedMatch && notDispensed);
            if (!rxOk) {
              const rxCodeToRelease = String(order.rx_code || '').trim();
              if (rxCodeToRelease && notDispensed) {
                await supabase.rpc('release_prescription_reservation', {
                  p_rx_code: rxCodeToRelease,
                  p_order_ref: String(order.id),
                });
              }
            }
          }
          if (!rxOk) {
            return NextResponse.json(
              { error: 'Approved prescription covering all POM items is required before payment.' },
              { status: 403 }
            );
          }
        }
      }
    }

    const reference = `RUK-${orderId || 'TEST'}-${Date.now()}`;
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

    const response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        amount: Math.round(Number(amountNgn) * 100),
        reference,
        callback_url: `${siteUrl}/checkout/verify`,
        metadata: { order_id: orderId || null, pharmacy: 'Rukayyah Pharmaceutical Ltd' },
      }),
    });

    const data = await response.json();
    if (!response.ok || !data.status) {
      return NextResponse.json({ error: data.message || 'Paystack initialization failed' }, { status: 400 });
    }

    const finalReference = String(data?.data?.reference || reference);
    if (orderId && supabase) {
      const { error: updateErr } = await supabase
        .from('orders')
        .update({ payment_reference: finalReference })
        .eq('id', orderId);
      if (updateErr) {
        return NextResponse.json({ error: `Failed to save payment_reference: ${updateErr.message}` }, { status: 500 });
      }
    }

    return NextResponse.json({
      authorization_url: data.data.authorization_url,
      access_code: data.data.access_code,
      reference: finalReference,
    });
  } catch {
    return NextResponse.json({ error: 'Server error initializing payment' }, { status: 500 });
  }
}

