import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PENDING_PACKING: ['SEALED_READY', 'READY_FOR_PICKUP'],
  AWAITING_PACKING: ['SEALED_READY', 'READY_FOR_PICKUP'],
  READY_FOR_PICKUP: ['OUT_FOR_DELIVERY'],
  SEALED_READY: ['OUT_FOR_DELIVERY'],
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

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('ruk_session')?.value;
  const role = cookieStore.get('ruk_role')?.value;
  const riderId = cookieStore.get('ruk_rider_id')?.value;

  if (!sessionToken || !role) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!['MANAGER', 'RIDER', 'SALES', 'STAFF'].includes(role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await context.params;
  const supabase = getServiceClient();

  let query = supabase.from('orders').select('*').eq('id', id);
  if (role === 'RIDER') {
    if (!riderId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    query = query.eq('rider_id', riderId);
  }

  const { data, error } = await query.maybeSingle();
  if (error) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  }

  return NextResponse.json({ order: sanitizeOrder(data as Record<string, unknown>, role) });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get('ruk_session')?.value;
    const role = cookieStore.get('ruk_role')?.value;
    const riderId = cookieStore.get('ruk_rider_id')?.value;

    if (!sessionToken || !role) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!['MANAGER', 'RIDER', 'SALES', 'STAFF'].includes(role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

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
      .select('id, rider_id, fulfilment_status, delivery_otp, payment_status, prescription_id')
      .eq('id', id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    if (role === 'RIDER') {
      if (!riderId || existing.rider_id !== riderId) {
        return NextResponse.json({ error: 'Forbidden: order not assigned to rider.' }, { status: 403 });
      }
    }

    const gatedStatuses = new Set(['SEALED_READY', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    const rxGatedStatuses = new Set(['SEALED_READY', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY']);
    if (rxGatedStatuses.has(nextStatus) && existing.prescription_id) {
      const rxRef = String(existing.prescription_id).trim();
      const { data: rxRow, error: rxErr } = await supabase
        .from('prescriptions')
        .select('id, rx_code, status')
        .or(`id.eq.${rxRef},rx_code.eq.${rxRef}`)
        .maybeSingle();
      if (rxErr || !rxRow || String(rxRow.status || '').toUpperCase() !== 'APPROVED') {
        return NextResponse.json(
          { error: 'Prescription approval required: linked prescription must be APPROVED before sealing or dispatch.' },
          { status: 409 }
        );
      }
    }
    if (gatedStatuses.has(nextStatus) && String(existing.payment_status || '').toUpperCase() !== 'PAID') {
      return NextResponse.json(
        { error: 'Payment required: order must be PAID before sealing, dispatching, or delivering.' },
        { status: 409 }
      );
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
    if (nextStatus === 'SEALED_READY') {
      updatePayload.sealed_at = new Date().toISOString();
    }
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

        if (nextStatus === 'DELIVERED' && updated.rider_id) {
      const fee = Number(updated.delivery_fee || 0);
      if (fee > 0) {
        const { data: existingEntry } = await supabase
          .from('rider_wallet_entries')
          .select('id')
          .eq('order_id', updated.id)
          .eq('entry_type', 'CREDIT_DELIVERY')
          .maybeSingle();

        if (!existingEntry) {
          await supabase.from('rider_wallet_entries').insert({
            rider_id: updated.rider_id,
            order_id: updated.id,
            entry_type: 'CREDIT_DELIVERY',
            status: 'AVAILABLE',
            amount: fee,
            notes: `Delivery fee for ${updated.order_ref || updated.id}`,
          });
        }
      }
    }

    return NextResponse.json({ order: sanitizeOrder(updated as Record<string, unknown>, role) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}


