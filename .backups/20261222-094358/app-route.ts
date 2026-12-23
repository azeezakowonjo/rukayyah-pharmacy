import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
process.env.NEXT_PUBLIC_SUPABASE_URL!,
process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
try {
const body = await req.json();
const paymentReference = String(body.paymentReference || "").trim();
const paymentGateway = String(body.paymentGateway || "");
const items = Array.isArray(body.items) ? body.items : [];

if (paymentReference.length < 4) return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
if (items.length === 0) return NextResponse.json({ error: "Basket is empty." }, { status: 400 });
if (!["POS_TERMINAL_TRANSFER", "PAYSTACK", "FLUTTERWAVE"].includes(paymentGateway)) {
  return NextResponse.json({ error: "Unsupported payment gateway." }, { status: 400 });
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

const normalized = items.map((line: { productId: string; quantity: number }) => {
  const p = map.get(line.productId)!;
  const qty = Math.max(1, Math.floor(Number(line.quantity) || 0));
  if (p.stock_qty < qty) throw new Error(`Insufficient stock for ${p.sku}.`);
  const unitPrice = Number((Number(p.cost_price) * 1.3).toFixed(2));
  const lineTotal = unitPrice * qty;
  subtotalAmount += lineTotal;
  coldChainFee += Number(p.cold_chain_fee || 0) * qty;
  return { product_id: p.id, sku: p.sku, name: p.name, quantity: qty, unit_cost_price: Number(p.cost_price), unit_price: unitPrice, line_total: lineTotal };
});

const totalAmount = subtotalAmount + coldChainFee;
const orderRef = `POS-${Date.now().toString().slice(-6)}`;

const { data: order, error: orderErr } = await supabase
  .from("orders")
  .insert({
    order_ref: orderRef,
    customer_name: String(body.customerName || "Walk-in Counter (Samaru)").trim(),
    channel: "POS_STORE",
    delivery_zone: "WALK_IN",
    subtotal_amount: subtotalAmount,
    cold_chain_fee: coldChainFee,
    delivery_fee: 0,
    total_amount: totalAmount,
    payment_gateway: paymentGateway,
    payment_status: "PAID",
    payment_reference: paymentReference,
    fulfilment_status: "COMPLETED_POS",
    stock_deducted: true,
    is_quarantined: false,
  })
  .select("id, order_ref, created_at")
  .single();

if (orderErr || !order) return NextResponse.json({ error: orderErr?.message || "Order insert failed." }, { status: 500 });

const { error: itemsErr } = await supabase.from("order_items").insert(
  normalized.map((it: { product_id: string; sku: string; name: string; quantity: number; unit_price: number; line_total: number }) => ({ order_id: order.id, product_id: it.product_id, quantity: it.quantity, unit_cost_price: map.get(it.product_id)?.cost_price ?? 0, unit_retail_price: it.unit_price }))
);
if (itemsErr) return NextResponse.json({ error: itemsErr.message }, { status: 500 });

for (const it of normalized) {
  const p = map.get(it.product_id)!;
  const { data: updatedProd, error: stockErr } = await supabase.from("products").update({ stock_qty: p.stock_qty - it.quantity }).eq("id", p.id).select("id, stock_qty").single(); if (stockErr || !updatedProd) throw new Error(stockErr?.message || `Stock update failed for ${it.sku}.`);
}

return NextResponse.json({
  receipt: {
    orderRef: order.order_ref,
    channel: "POS_STORE",
    fulfilmentStatus: "COMPLETED_POS",
    paymentGateway,
    paymentReference,
    pharmacistNote: String(body.pharmacistNote || "On-site Rx check"),
    subtotalAmount,
    coldChainFee,
    totalAmount,
    createdAt: order.created_at,
    items: normalized.map((it: { product_id: string; sku: string; name: string; quantity: number; unit_price: number; line_total: number }) => ({
      sku: it.sku,
      name: it.name,
      quantity: it.quantity,
      unitPrice: it.unit_price,
      lineTotal: it.line_total,
    })),
  },
}, { status: 201 });
} catch (err) {
return NextResponse.json({ error: err instanceof Error ? err.message : "POS commit failed." }, { status: 400 });
}
}