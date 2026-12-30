'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Search, ShoppingCart, Trash2, ShieldCheck, AlertCircle } from 'lucide-react';
import { addToPosCart, type CartLine } from '@/lib/pos-cart';

type CatalogItem = {
  id?: string;
  sku: string;
  name: string;
  price: number;
  stock?: number;
  requires_rx?: boolean;
};

type PaymentGateway = 'BANK_TRANSFER' | 'POS' | 'CASH';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export default function PosPage() {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  const [posId, setPosId] = useState<string | undefined>(undefined);
  const selectedMed = useMemo(
    () => catalog.find((m) => m.id === posId) ?? null,
    [catalog, posId]
  );
  const [posName, setPosName] = useState('');
  const [posSku, setPosSku] = useState('');
  const [posQty, setPosQty] = useState(1);
  const [posAmount, setPosAmount] = useState(0);
  const [posRequiresRx, setPosRequiresRx] = useState(false);

  const [basket, setBasket] = useState<CartLine[]>([]);
  const [posSearch, setPosSearch] = useState('');
  const [customerName, setCustomerName] = useState('Walk-in Counter Sale');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentGateway, setPaymentGateway] =
    useState<PaymentGateway>('BANK_TRANSFER');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [posPharmacistRef, setPosPharmacistRef] = useState('On-site Rx check');

  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recentRefs, setRecentRefs] = useState<string[]>([]);

  useEffect(() => {
    if (!supabaseUrl || !supabaseAnonKey) return;
    let active = true;

    (async () => {
      try {
        const res = await fetch(`${supabaseUrl}/rest/v1/products?select=*&is_active=eq.true&limit=200`, {
          headers: {
            apikey: supabaseAnonKey,
            Authorization: `Bearer ${supabaseAnonKey}`,
          },
        });
        if (!res.ok || !active) return;
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        if (!active) return;

        const mapped: CatalogItem[] = rows.map((r, idx) => ({
          id: typeof r.id === 'string' ? r.id : undefined,
          sku: String(r.sku ?? `SKU-${idx + 1}`),
          name: String(r.name ?? r.medicine_name ?? r.sku ?? 'Medicine'),
          price: Number(r.retail_price ?? r.price ?? r.unit_price ?? r.selling_price ?? r.price_ngn ?? 0) || 0,
          stock:
            typeof r.stock_qty === 'number'
              ? r.stock_qty
              : typeof r.stock === 'number'
                ? r.stock
                : undefined,
          requires_rx: Boolean(r.requires_prescription ?? r.requires_rx ?? false),
        }));
        setCatalog(mapped);
      } catch {
        // Keep manual entry usable if inventory fetch fails
      }
    })();

    const posQuery = posSearch.trim().toLowerCase();

  return () => {
      active = false;
    };
  }, []);

  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalog.slice(0, 12);
    return catalog
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [catalog, searchQuery]);

  const selectMedicine = (item: CatalogItem) => {
    setPosId(item.id);
    setPosName(item.name);
    setPosSku(item.sku);
    setPosAmount(Number.isFinite(item.price) ? item.price : 0);
    setPosRequiresRx(Boolean(item.requires_rx));
    setSearchQuery(`${item.name} (${item.sku})`);
    setShowDropdown(false);
  };

  const handleAddToBasket = () => {
    if (!selectedMed) {
      setErrorMessage('Select a medicine/SKU before adding to the basket.');
      return;
    }
    const catalogPrice = Number(selectedMed.price);
    if (!Number.isFinite(catalogPrice) || catalogPrice <= 0) {
      setErrorMessage('Selected medicine has no valid catalog price. Update pricing in Inventory.');
      return;
    }
    setErrorMessage(null);
    const cleanSku = posSku.trim();
    const qty = Math.max(1, Number(posQty) || 1);
    const unitPrice = catalogPrice;

    if (!cleanSku) {
      setErrorMessage('Select or enter a medicine SKU before adding to basket.');
      return;
    }

    const line: CartLine = {
      medicine_id: posId ?? cleanSku,
      sku: cleanSku,
      name: posName.trim() || cleanSku,
      qty,
      unit_price: unitPrice,
      requires_rx: posRequiresRx,
    };

    setBasket((prev) => addToPosCart(prev, line));
    setPosSku('');
    setPosQty(1);
    setPosAmount(0);
    setSearchQuery('');
    setShowDropdown(false);
    setPosId(undefined);
  };

  const updateLineQty = (medicineId: string, delta: number) => {
    setBasket((prev) =>
      prev
        .map((row) =>
          row.medicine_id === medicineId ? { ...row, qty: row.qty + delta } : row
        )
        .filter((row) => row.qty > 0)
    );
  };

  const removeLine = (medicineId: string) => {
    setBasket((prev) => prev.filter((row) => row.medicine_id !== medicineId));
  };

  const basketTotal = useMemo(
    () => basket.reduce((sum, row) => sum + row.qty * row.unit_price, 0),
    [basket]
  );

  const canCommitSale =
    basket.length > 0 &&
    paymentConfirmed &&
    paymentReference.trim().length >= 4 &&
    !submitting;

  const handleRecordPosSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (basket.length === 0) {
      setErrorMessage('Add at least one medicine to the basket before recording a sale.');
      return;
    }
    if (!paymentConfirmed) {
      setErrorMessage('Confirm payment receipt before committing the POS sale.');
      return;
    }
    if (paymentReference.trim().length < 4) {
      setErrorMessage('Enter a valid transfer/terminal reference or cash receipt note (min 4 chars).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/pos/commit', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim() || 'Walk-in Counter Sale',
          customerPhone: customerPhone.trim() || 'POS-COUNTER',
          paymentGateway: paymentGateway === 'BANK_TRANSFER' || paymentGateway === 'POS' || paymentGateway === 'CASH' ? 'POS_TERMINAL_TRANSFER' : paymentGateway,
          paymentReference: paymentReference.trim(),
          paymentConfirmed: true,
          pharmacistSignoff: posPharmacistRef.trim() || 'On-site Rx check',
          items: basket.map((row) => ({
            medicine_id: row.medicine_id,
            sku: row.sku,
            qty: row.qty,
            unit_price: row.unit_price,
          })),
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        order?: { order_ref?: string; total_amount?: number };
      };

      if (!res.ok || !json.ok) {
        setErrorMessage(json.error || `POS commit failed (${res.status}).`);
        return;
      }

      const refLabel = json.order?.order_ref ?? paymentReference.trim();
      setStatusMessage(
        `Recorded counter sale ${refLabel} (${basket.length} item line(s), ₦${basketTotal.toLocaleString('en-NG')}).`
      );
      setRecentRefs((prev) => [refLabel, ...prev.slice(0, 4)]);
      setBasket([]);
      setPaymentReference('');
      setPaymentConfirmed(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error while committing POS sale.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const posQuery = posSearch.trim().toLowerCase();

  return (
    <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900">
          Rukayyah Pharmacy — Samaru Counter POS
        </h1>
        <p className="text-xs text-slate-600">
          Multi-item basket with payment-before-commit verification.
        </p>
      </header>

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      <form onSubmit={handleRecordPosSale} className="space-y-4 text-xs">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="relative">
            <label className="block font-bold text-slate-700 mb-1">
              Smart Medicine Search (Name or SKU)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onFocus={() => setShowDropdown(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowDropdown(true);
                }}
                placeholder="Type amoxicillin, paracetamol, insulin, or SKU..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300"
              />
            </div>

            {showDropdown && matches.length > 0 && (
              <div className="mt-1 rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100 max-h-60 overflow-auto z-20">
                {matches.map((item) => (
                  <button
                    key={`${item.sku}-${item.name}`}
                    type="button"
                    onClick={() => selectMedicine(item)}
                    className="w-full text-left px-3 py-2.5 hover:bg-emerald-50 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{item.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {item.sku}
                        {typeof item.stock === 'number' && !Number.isNaN(item.stock)
                          ? ` • Stock: ${item.stock}`
                          : ''}
                      </div>
                    </div>
                    <span className="font-bold text-emerald-800 shrink-0">
                      ₦{item.price.toLocaleString('en-NG')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Selected SKU</label>
              <input
                value={posSku}
                onChange={(e) => setPosSku(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Quantity</label>
              <input
                type="number"
                min={1}
                value={posQty}
                onChange={(e) => setPosQty(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Unit Price (?) — Locked</label>
              <div
                aria-readonly="true"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-100 font-semibold text-slate-800 select-none"
              >
                {selectedMed && Number(selectedMed.price) > 0
                  ? `₦${Number(selectedMed.price).toLocaleString('en-NG')}`
                  : '—'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAddToBasket}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
          >
            + Add to Basket
          </button>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
                          <div className="mb-3">
              <input
                type="text"
                value={posSearch}
                onChange={(e) => setPosSearch(e.target.value)}
                placeholder="Search drug name, generic, SKU..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <ShoppingCart className="w-4 h-4 text-emerald-800" />
              Customer Basket ({basket.length} line{basket.length === 1 ? '' : 's'})
            </h2>
            <span className="font-bold text-emerald-900">
              Total: ₦{basketTotal.toLocaleString('en-NG')}
            </span>
          </div>

          {basket.length === 0 ? (
            <p className="text-slate-500 py-2">
              No medicines added yet. Select items above and click <strong>+ Add to Basket</strong>.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {basket.map((row) => (
                <div
                  key={row.medicine_id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-slate-900">{row.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {row.sku} • ₦{row.unit_price.toLocaleString('en-NG')} each
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateLineQty(row.medicine_id, -1)}
                      className="px-2 py-1 rounded border border-slate-300 font-bold"
                    >
                      -
                    </button>
                    <span className="font-mono w-6 text-center">{row.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateLineQty(row.medicine_id, 1)}
                      className="px-2 py-1 rounded border border-slate-300 font-bold"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => removeLine(row.medicine_id)}
                      aria-label={`Remove ${row.name}`}
                      className="p-1 text-red-700 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Patient / Customer Name
              </label>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Phone (Optional)
              </label>
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="080..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Payment Method</label>
              <select
                value={paymentGateway}
                onChange={(e) => setPaymentGateway(e.target.value as PaymentGateway)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white"
              >
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="POS">POS</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Payment / Terminal Reference (min 4 chars)
              </label>
              <input
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="e.g. TRF-98412, POS-01, or CASH"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              On-Site Pharmacist Supervision Note
            </label>
            <input
              value={posPharmacistRef}
              onChange={(e) => setPosPharmacistRef(e.target.value)}
              placeholder="e.g. Pharm. Shittu - verified on bench"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
            />
          </div>

          <label className="flex items-center gap-2 pt-1 font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={paymentConfirmed}
              onChange={(e) => setPaymentConfirmed(e.target.checked)}
              className="rounded border-slate-300"
            />
            Payment received and verified before committing sale
          </label>

          <button
            type="submit"
            disabled={!canCommitSale}
            className="px-4 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white font-bold"
          >
            {submitting
              ? 'Recording Sale...'
              : `Record Walk-In Sale (₦${basketTotal.toLocaleString('en-NG')})`}
          </button>
        </section>
      </form>

      {recentRefs.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="font-bold text-slate-700 mb-1">Recent Session Receipts</div>
          <div className="flex flex-wrap gap-2 font-mono">
            {recentRefs.map((ref) => (
              <span key={ref} className="px-2 py-1 rounded bg-white border border-slate-200">
                {ref}
              </span>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
