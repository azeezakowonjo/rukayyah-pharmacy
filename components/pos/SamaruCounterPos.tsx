"use client";
import React, { useMemo, useState } from "react";

export interface PosCatalogItem {
id: string; sku: string; name: string; unitPrice: number; stockQty: number;
coldChainFee?: number; requiresRx?: boolean; pcn24InStoreOnly?: boolean;
}
export interface PosReceipt {
orderRef: string; channel: "POS_STORE"; fulfilmentStatus: "COMPLETED_POS";
paymentGateway: "POS_TERMINAL_TRANSFER" | "PAYSTACK" | "FLUTTERWAVE";
paymentReference: string; pharmacistNote: string; subtotalAmount: number;
coldChainFee: number; totalAmount: number; createdAt: string;
items: Array<{ sku: string; name: string; quantity: number; unitPrice: number; lineTotal: number }>;
}
interface Props {
catalog: PosCatalogItem[]; surface: "POS_PAGE" | "ADMIN_TAB";
onCommitted?: (r: PosReceipt) => void; onPrintReceipt?: (r: PosReceipt) => Promise<void> | void;
}
export default function SamaruCounterPos({ catalog, surface, onCommitted, onPrintReceipt }: Props) {
const [query, setQuery] = useState("");
const [basket, setBasket] = useState<Array<{ product: PosCatalogItem; quantity: number }>>([]);
const [paymentGateway, setPaymentGateway] = useState<PosReceipt["paymentGateway"]>("POS_TERMINAL_TRANSFER");
const [paymentReference, setPaymentReference] = useState("");
const [pharmacistNote, setPharmacistNote] = useState("On-site Rx check");
  const [rxCode, setRxCode] = useState("");
const [rxVerified, setRxVerified] = useState(false);
const [submitting, setSubmitting] = useState(false);
const [error, setError] = useState<string | null>(null);
const [receipts, setReceipts] = useState<PosReceipt[]>([]);
const [selectedReceipt, setSelectedReceipt] = useState<PosReceipt | null>(null);

const filtered = useMemo(() => {
const q = query.trim().toLowerCase();
return q ? catalog.filter((p) => p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) : catalog.slice(0, 8);
}, [catalog, query]);
const subtotal = useMemo(() => basket.reduce((s, l) => s + l.product.unitPrice * l.quantity, 0), [basket]);
const coldChain = useMemo(() => basket.reduce((s, l) => s + (l.product.coldChainFee ?? 0) * l.quantity, 0), [basket]);
const total = subtotal + coldChain;

function updateQty(productId: string, delta: number) {
  setError(null);
  setBasket((prev) =>
    prev
      .map((l) => l.product.id === productId ? { ...l, quantity: Math.min(l.product.stockQty, l.quantity + delta) } : l)
      .filter((l) => l.quantity > 0)
  );
}

function removeItem(productId: string) {
  setError(null);
  setBasket((prev) => prev.filter((l) => l.product.id !== productId));
}

function addItem(p: PosCatalogItem) {
if (p.stockQty <= 0) return;
setError(null);
setBasket((prev) => {
  const ex = prev.find((l) => l.product.id === p.id);
  return ex ? prev.map((l) => l.product.id === p.id ? { ...l, quantity: Math.min(p.stockQty, l.quantity + 1) } : l) : [...prev, { product: p, quantity: 1 }];
});
}
async function handleCommit(e: React.FormEvent) {
e.preventDefault(); setError(null);
const ref = paymentReference.trim();
if (basket.length === 0) return setError("Add at least one item.");
if (ref.length < 4) return setError("Payment reference must be at least 4 characters.");
if (basket.some((l) => l.product.requiresRx || l.product.pcn24InStoreOnly) && !rxVerified) return setError("Confirm pharmacist verification.");
setSubmitting(true);
try {
  const res = await fetch("/api/pos/commit", {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ surface, paymentGateway, paymentReference: ref, pharmacistNote: pharmacistNote.trim() || "On-site Rx check", rx_code: rxCode.trim().toUpperCase() || undefined, items: basket.map((l) => ({ productId: l.product.id, quantity: l.quantity })) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Commit failed.");
  setReceipts((prev) => [data.receipt, ...prev.slice(0, 9)]);
  setSelectedReceipt(data.receipt); setBasket([]); setPaymentReference(""); setRxCode(""); setRxVerified(false);
  onCommitted?.(data.receipt);
  if (onPrintReceipt) Promise.resolve(onPrintReceipt(data.receipt)).catch(() => {});
} catch (err) { setError(err instanceof Error ? err.message : "Commit failed."); }
finally { setSubmitting(false); }
}
return (
<form onSubmit={handleCommit} className="space-y-4">
  <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Samaru Counter POS</h2><span className="text-xs rounded bg-slate-100 px-2 py-1">Prices Locked (DB)</span></div>
  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search SKU or drug name..." className="w-full rounded border px-3 py-2 text-sm" />
  <input value={rxCode} onChange={(e) => setRxCode(e.target.value.toUpperCase())} placeholder="Optional RX code (e.g. RX-6221)" className="w-full rounded border px-3 py-2 text-sm font-mono uppercase" />
  <div className="grid grid-cols-2 gap-2">
    {filtered.map((item) => (
      <button type="button" key={item.id} disabled={item.stockQty <= 0} onClick={() => addItem(item)} className="rounded border p-2 text-left text-sm disabled:opacity-50">
        <div className="font-medium">{item.sku} - {item.name}</div>
        <div className="text-xs text-slate-600">NGN {item.unitPrice.toLocaleString()} | Stock: {item.stockQty}</div>
      </button>
    ))}
  </div>
  <div className="rounded border p-3 space-y-1 text-sm">
    {basket.map((l) => (
  <div key={l.product.id} className="flex items-center justify-between gap-2">
    <span className="truncate">{l.product.sku} x {l.quantity}</span>
    <div className="flex items-center gap-1 shrink-0">
      <button type="button" onClick={() => updateQty(l.product.id, -1)} className="rounded border px-2 py-0.5 text-xs" aria-label={`Decrease ${l.product.sku}`}>-</button>
      <button type="button" onClick={() => updateQty(l.product.id, 1)} disabled={l.quantity >= l.product.stockQty} className="rounded border px-2 py-0.5 text-xs disabled:opacity-50" aria-label={`Increase ${l.product.sku}`}>+</button>
      <button type="button" onClick={() => removeItem(l.product.id)} className="rounded border px-2 py-0.5 text-xs text-red-700" aria-label={`Remove ${l.product.sku}`}>x</button>
      <span className="ml-1">NGN {(l.product.unitPrice * l.quantity).toLocaleString()}</span>
    </div>
  </div>
))}
    <div className="border-t pt-2 font-semibold flex justify-between"><span>Total (cold-chain NGN {coldChain.toLocaleString()})</span><span>NGN {total.toLocaleString()}</span></div>
  </div>
  <div className="grid grid-cols-2 gap-2">
    <select value={paymentGateway} onChange={(e) => setPaymentGateway(e.target.value as PosReceipt["paymentGateway"])} className="rounded border px-3 py-2 text-sm">
      <option value="POS_TERMINAL_TRANSFER">POS_TERMINAL_TRANSFER</option><option value="PAYSTACK">PAYSTACK</option><option value="FLUTTERWAVE">FLUTTERWAVE</option>
    </select>
    <input value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Reference (min 4 chars)" className="rounded border px-3 py-2 text-sm" />
  </div>
  <input value={pharmacistNote} onChange={(e) => setPharmacistNote(e.target.value)} placeholder="Pharmacist note" className="w-full rounded border px-3 py-2 text-sm" />
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rxVerified} onChange={(e) => setRxVerified(e.target.checked)} />Pharmacist verified payment and Rx/PCN-24 eligibility</label>
  {error && <p className="text-sm text-red-600">{error}</p>}
  <button type="submit" disabled={submitting} className="w-full rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{submitting ? "Committing..." : "Record Walk-In Sale"}</button>
  {receipts.length > 0 && <div className="flex flex-wrap gap-2">{receipts.map((r) => <button type="button" key={r.orderRef} onClick={() => setSelectedReceipt(r)} className="rounded border px-2 py-1 text-xs">{r.orderRef} - NGN {r.totalAmount.toLocaleString()}</button>)}</div>}
  {selectedReceipt && <div className="rounded border bg-slate-50 p-3 text-xs space-y-1"><div className="flex justify-between font-semibold"><span>Receipt {selectedReceipt.orderRef}</span><button type="button" onClick={() => setSelectedReceipt(null)}>Close</button></div><div>{selectedReceipt.paymentGateway} | Ref: {selectedReceipt.paymentReference}</div>{onPrintReceipt && <button type="button" onClick={() => Promise.resolve(onPrintReceipt(selectedReceipt)).catch(() => {})} className="rounded border bg-white px-2.5 py-1">Reprint 80mm Receipt</button>}</div>}
</form>
);
}