import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  READY_FOR_PICKUP: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
};

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const nextStatus = String(body?.fulfilment_status || '').trim();
    const providedOtp = body?.delivery_otp !== undefined ? String(body.delivery_otp).trim() : '';

    if (!id || !nextStatus) {
      return NextResponse.json({ error: 'Order id and fulfilment_status are required.' }, { status: 400 });
    }

    const supabase = getServiceClient();
    const { data: existing, error: fetchErr } = await supabase
      .from('orders')
      .select('id, fulfilment_status, delivery_otp')
      .eq('id', id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const allowed = ALLOWED_TRANSITIONS[existing.fulfilment_status] || [];
    if (!allowed.includes(nextStatus)) {
      return NextResponse.json(
        { error: `Invalid transition from ${existing.fulfilment_status} to ${nextStatus}.` },
        { status: 409 }
      );
    }

    if (nextStatus === 'DELIVERED' && existing.delivery_otp && existing.delivery_otp !== providedOtp) {
      return NextResponse.json({ error: 'Invalid delivery OTP.' }, { status: 400 });
    }

    const updatePayload: Record<string, string> = {
      fulfilment_status: nextStatus,
    };
    if (nextStatus === 'OUT_FOR_DELIVERY') {
      updatePayload.dispatched_at = new Date().toISOString();
    }
    if (nextStatus === 'DELIVERED') {
      updatePayload.delivered_at = new Date().toISOString();
    }

    const { data: updated, error: updateErr } = await supabase
      .from('orders')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message || 'Could not update order.', code: updateErr?.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ order: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
