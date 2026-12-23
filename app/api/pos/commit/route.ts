import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

interface PosLineItem {
  product_id: string;
  sku: string;
  name: string;
  quantity: number;
  unit_cost_price: number;
  unit_price: number;
  line_total: number;
  cold_chain_fee?: number;
}

const ALLOWED_ROLES = new Set(["SALES", "MANAGER"]);

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get("ruk_session")?.value;
    const role = cookieStore.get("ruk_role")?.value;

    if (!sessionToken || !role) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!ALLOWED_ROLES.has(role)) {
      return NextResponse.json({ error: "Forbidden: POS commit requires SALES or MANAGER role." }, { status: 403 });
    }

    const body = await req.json();
    const paymentReference = String(body.paymentReference || "").trim();
    const paymentGateway = String(body.paymentGateway || "");
    const items = Array.isArray(body.items) ? body.items : [];

    if (paymentGateway !== "CASH" && paymentReference.length < 4) {
      return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
    }
    if (items.length === 0) {
      return NextResponse.json({ error: "Basket is empty." }, { status: 400 });
    }
    if (!["CASH", "POS_TERMINAL_TRANSFER", "PAYSTACK", "FLUTTERWAVE"].includes(paymentGateway)) {
      return NextResponse.json({ error: "Unsupported payment gateway." }, { status: 400 });
    }

const normalizedRef = String(paymentReference || '').trim();
const effectivePaymentReference =
  normalizedRef ||
  (paymentGateway === 'CASH'
    ? `CASH-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`
    : '');

const { data: existingOrder } = await supabase
      .from("orders")
      .select("id, order_ref, total_amount, payment_status")
      .eq("payment_reference", effectivePaymentReference)
      .maybeSingle();

    if (existingOrder) {
  return NextResponse.json(
    {
      ok: true,
      idempotent: true,
      order: existingOrder,
      order_ref: existingOrder.order_ref,
    },
    { status: 200 }
  );
}

    const ids = items.map((i: { productId: string }) => i.productId);
    const { data: products, error: prodErr } = await supabase
      .from("products")
      .select("id, sku, name, cost_price, stock_qty, cold_chain_fee")
      .in("id", ids);

    if (prodErr || !products || products.length !== ids.length) {
      return NextResponse.json({ error: "One or more products not found." }, { status: 400 });
    }

    const map = new Map(products.map((p) => [p.id, p]));
    let subtotalAmount = 0;
    let coldChainFee = 0;

    const normalized: PosLineItem[] = items.map((line: { productId: string; quantity: number }) => {
      const p = map.get(line.productId)!;
      const qty = Math.max(1, Math.floor(Number(line.quantity) || 0));
      if (p.stock_qty < qty) {
        throw new Error(`Insufficient stock for ${p.sku}.`);
      }
      const unitCostPrice = Number(p.cost_price);
      const unitPrice = Number((unitCostPrice * 1.3).toFixed(2));
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      subtotalAmount = Number((subtotalAmount + lineTotal).toFixed(2));
      coldChainFee = Number((coldChainFee + Number(p.cold_chain_fee || 0) * qty).toFixed(2));
      return {
        product_id: p.id,
        sku: p.sku,
        name: p.name,
        quantity: qty,
        unit_cost_price: unitCostPrice,
        unit_price: unitPrice,
        line_total: lineTotal,
      };
    });

    const totalAmount = Number((subtotalAmount + coldChainFee).toFixed(2));
    const orderRef = `POS-${Date.now().toString().slice(-6)}`;

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        order_ref: orderRef,
        channel: "POS_STORE",
        delivery_zone: "WALK_IN",
        subtotal_amount: subtotalAmount,
        cold_chain_fee: coldChainFee,
        delivery_fee: 0,
        total_amount: totalAmount,
        payment_gateway: paymentGateway,
        payment_reference: effectivePaymentReference,
        payment_status: "PAID",
        customer_name: String(body.customerName || "Walk-in Counter (Samaru)").trim(),
      })
      .select("id, order_ref, total_amount, payment_status")
      .single();

    if (orderErr || !order) {
      return NextResponse.json({ error: orderErr?.message || "Failed to create order." }, { status: 500 });
    }

    const orderItemsPayload = normalized.map((it: PosLineItem) => ({
  order_id: order.id,
  product_id: it.product_id,
  quantity: it.quantity,
  unit_cost_price: it.unit_cost_price,
  unit_retail_price: it.unit_price,
  cold_chain_fee: it.cold_chain_fee ?? 0,
}));

    const { error: itemsErr } = await supabase.from("order_items").insert(orderItemsPayload);
    if (itemsErr) {
      return NextResponse.json({ error: itemsErr.message }, { status: 500 });
    }

    for (const it of normalized) {
      const p = map.get(it.product_id)!;
      const { error: stockErr } = await supabase
        .from("products")
        .update({ stock_qty: p.stock_qty - it.quantity })
        .eq("id", it.product_id);
      if (stockErr) {
        return NextResponse.json({ error: `Stock update failed for ${it.sku}.` }, { status: 500 });
      }
    }

    const safeItems = normalized.map(({ unit_cost_price: _cost, ...rest }) => rest);
    return NextResponse.json({ order, items: safeItems }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected POS error.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}


