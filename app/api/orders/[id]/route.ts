import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, requireRoles } from '@/lib/authz';
import { createClient } from '@supabase/supabase-js';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PENDING_DISPENSING: ['DISPENSED', 'SEALED_READY', 'READY_FOR_PICKUP'],
  PENDING_PACKING: ['DISPENSED', 'SEALED_READY', 'READY_FOR_PICKUP'],
  AWAITING_PACKING: ['DISPENSED', 'SEALED_READY', 'READY_FOR_PICKUP'],
  DISPENSED: ['OUT_FOR_DELIVERY', 'DELIVERED'],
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
  if (role === 'RIDER') {
    const {
      gateway_fee: _f,
      net_settlement: _s,
      total_amount: _t,
      ...safeForRider
    } = row;
    return safeForRider;
  }

  if (role === 'PHARMACIST') {
    const {
      gateway_fee: _f,
      net_settlement: _s,
      total_amount: _t,
      delivery_fee: _d,
      ...safeForPharmacist
    } = row;
    return safeForPharmacist;
  }

  return row;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const role = auth.role;
  const riderId = auth.riderId;
  const denied = requireRoles(auth, ['MANAGER', 'PHARMACIST', 'RIDER', 'STAFF']);
  if (denied) return denied;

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
    const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const role = auth.role;
  const riderId = auth.riderId;
  const denied = requireRoles(auth, ['MANAGER', 'PHARMACIST', 'RIDER', 'STAFF']);
  if (denied) return denied;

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

    const gatedStatuses = new Set(['DISPENSED', 'SEALED_READY', 'OUT_FOR_DELIVERY', 'DELIVERED']);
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

if (nextStatus === 'SEALED_READY' && !['MANAGER', 'PHARMACIST'].includes(role)) {
  return NextResponse.json({ error: 'Forbidden: pharmacist or manager seal required.' }, { status: 403 });
}
if (nextStatus === 'SEALED_READY' && String(existing.payment_status || '').toUpperCase() !== 'PAID') {
  return NextResponse.json({ error: 'Order must be PAID before sealing for dispatch.' }, { status: 409 });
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
      const riderShare = Math.round(fee * 0.7);
      if (riderShare > 0) {
        const { data: existingEntry } = await supabase
          .from('rider_wallet_entries')
          .select('id')
          .eq('order_id', updated.id)
          .eq('entry_type', 'CREDIT_DELIVERY')
          .maybeSingle();

        if (!existingEntry) {
          const { error: walletInsertError } = await supabase.from('rider_wallet_entries').insert({
            rider_id: updated.rider_id,
            order_id: updated.id,
            entry_type: 'CREDIT_DELIVERY',
            status: 'AVAILABLE',
            amount: riderShare,
            notes: `70% rider delivery share for ${updated.order_ref || updated.id} (fee: ${fee})`,
          });
          if (walletInsertError) { console.error('[rider_wallet_entries insert failed]', { orderId: updated.id, riderId: updated.rider_id, amount: riderShare, code: walletInsertError.code, message: walletInsertError.message }); }
        }
      }
    }

    return NextResponse.json({ order: sanitizeOrder(updated as Record<string, unknown>, role) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}




