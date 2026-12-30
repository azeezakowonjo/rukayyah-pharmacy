import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, requireRoles } from '@/lib/authz';
import { createClient } from '@supabase/supabase-js';

const ALLOWED_POS_ROLES = ['MANAGER', 'PHARMACIST', 'STAFF'] as const;

export async function POST(req: NextRequest) {
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const role = auth.role;
  const denied = requireRoles(auth, [...ALLOWED_POS_ROLES], 'Forbidden: POS commit requires MANAGER, PHARMACIST, or STAFF role.');
  if (denied) return denied;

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

  const rxCode = String(payload.rx_code || payload.prescription_code || '').trim().toUpperCase();
  const phoneForRx =
    customerPhone && customerPhone !== 'POS-COUNTER' ? customerPhone : null;

  const supabase = createClient(url, key, { auth: { persistSession: false } });

  if (rxCode) {
    const { data: claimedRx, error: rxError } = await supabase.rpc('claim_prescription_code', {
      p_rx_code: rxCode,
      p_order_ref: orderRef,
      p_customer_phone: phoneForRx,
    });
    const { data: rxMeta } = await supabase
      .from('prescriptions')
      .select('rx_code, status, bound_product_ids, consumed_by_ref')
      .eq('rx_code', rxCode)
      .maybeSingle();

    const itemIds = payload.items
      .map((i: { productId?: string; product_id?: string }) =>
        String(i.productId || i.product_id || '').trim()
      )
      .filter(Boolean);

    const { data: productRows } = itemIds.length
      ? await supabase
          .from('products')
          .select('id, name, requires_prescription')
          .in('id', itemIds)
      : { data: [] as Array<{ id: string; name?: string; requires_prescription?: boolean }> };

    const pomProductIds = (productRows || [])
      .filter((p) => Boolean(p.requires_prescription))
      .map((p) => String(p.id));

    const boundIds = Array.isArray(rxMeta?.bound_product_ids)
      ? rxMeta.bound_product_ids.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];

    const hasOverride =
      Boolean(payload.pharmacistOverride) &&
      (role === 'PHARMACIST' || role === 'MANAGER') &&
      String(payload.pharmacistNote || payload.pharmacist_signoff || '').trim().length >= 5;

    if (pomProductIds.length > 0 && boundIds.length > 0) {
      const unboundPom = pomProductIds.filter((id) => !boundIds.includes(id));
      if (unboundPom.length > 0 && !hasOverride) {
        return NextResponse.json(
          {
            error: 'Prescription code does not cover one or more POM items in this basket.',
            rx_code: rxCode,
            unbound_product_ids: unboundPom,
          },
          { status: 409 }
        );
      }
    }

    if (rxMeta?.consumed_by_ref && rxMeta.consumed_by_ref !== orderRef && !hasOverride) {
      return NextResponse.json(
        { error: 'Prescription code has already been consumed by another order.', rx_code: rxCode },
        { status: 409 }
      );
    }

    if (rxError) {
      return NextResponse.json(
        { error: rxError.message, code: rxError.code },
        { status: 409 }
      );
    }

    if (!Array.isArray(claimedRx) || claimedRx.length === 0) {
      return NextResponse.json(
        {
          error:
            'Prescription code is invalid, not APPROVED, expired, phone-mismatched, or already used on another order.',
          rx_code: rxCode,
        },
        { status: 409 }
      );
    }
  }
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
