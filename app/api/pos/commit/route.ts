import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const ALLOWED_GATEWAYS = new Set([
  'POS_TERMINAL_TRANSFER',
  'PAYSTACK',
  'FLUTTERWAVE',
]);

type PosItem = {
  medicine_id: string;
  qty: number;
  unit_price: number;
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      orderRef,
      customerName,
      customerPhone,
      deliveryAddress,
      paymentGateway,
      paymentReference,
      paymentConfirmed,
      pharmacistSignoff,
      items,
    } = body as {
      orderRef?: string;
      customerName?: string;
      customerPhone?: string;
      deliveryAddress?: string;
      paymentGateway?: string;
      paymentReference?: string;
      paymentConfirmed?: boolean;
      pharmacistSignoff?: string;
      items?: PosItem[];
    };

    if (!paymentConfirmed) {
      return NextResponse.json(
        { error: 'Payment must be confirmed before committing POS sale.' },
        { status: 400 }
      );
    }

    if (!paymentGateway || !ALLOWED_GATEWAYS.has(paymentGateway)) {
      return NextResponse.json(
        { error: 'Select a valid POS payment method: Bank Transfer, POS, or Cash.' },
        { status: 400 }
      );
    }

    const ref = (paymentReference ?? '').trim();
    if (ref.length < 2) {
      return NextResponse.json(
        { error: 'Enter a valid transfer/terminal reference or cash receipt note.' },
        { status: 400 }
      );
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'At least one item is required.' },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json(
        { error: 'Server Supabase credentials missing.' },
        { status: 500 }
      );
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    const resolvedOrderRef =
      (orderRef ?? '').trim() || `POS-${Date.now().toString().slice(-6)}`;

    const { data, error } = await supabase.rpc('commit_pos_order', {
      p_order_ref: resolvedOrderRef,
      p_customer_name: (customerName ?? '').trim() || 'Walk-in Counter Sale',
      p_customer_phone: (customerPhone ?? '').trim() || 'POS-COUNTER',
      p_delivery_address:
        (deliveryAddress ?? '').trim() ||
        '8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria',
      p_payment_gateway: paymentGateway,
      p_payment_reference: ref,
      p_pharmacist_signoff:
        (pharmacistSignoff ?? '').trim() ||
        'Pharm. Shittu Muhammed Tajudeen (PCN Reg: 023537)',
      p_items: items,
    });

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, order: data?.[0] ?? null }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unexpected POS commit error.' },
      { status: 500 }
    );
  }
}
