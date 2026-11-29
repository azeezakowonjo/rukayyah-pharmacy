'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';

interface Product {
  id: string;
  name: string;
  category: string;
  cost_price: number;
  retail_price?: number;
  stock: number;
  requires_prescription?: boolean;
}

interface PrescriptionRecord {
  id: string;
  patient_name?: string;
  patient_phone?: string;
  file_path?: string;
  file_url?: string;
  status: string;
  notes?: string;
  created_at?: string;
}

interface PosCartItem {
  product: Product;
  quantity: number;
}

interface QueuedPosSale {
  queueId: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: string;
  items: { product_id: string; name: string; unit_price: number; quantity: number }[];
  totalAmount: number;
}

const OFFLINE_QUEUE_KEY = 'rukayyah_pos_offline_queue_v1';

export default function AdminPharmacyPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [queuedSales, setQueuedSales] = useState<QueuedPosSale[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Add / Price drug form (30% markup)
  const [drugName, setDrugName] = useState('');
  const [drugCategory, setDrugCategory] = useState('Antibiotics');
  const [costPriceInput, setCostPriceInput] = useState('');
  const [stockInput, setStockInput] = useState('20');
  const [requiresRx, setRequiresRx] = useState(false);
  const [savingDrug, setSavingDrug] = useState(false);

  // Walk-in POS state
  const [posSearch, setPosSearch] = useState('');
  const [posCart, setPosCart] = useState<PosCartItem[]>([]);
  const [posCustomerName, setPosCustomerName] = useState('Walk-in Customer');
  const [posCustomerPhone, setPosCustomerPhone] = useState('');
  const [posPaymentMethod, setPosPaymentMethod] = useState('Cash at Counter');
  const [recordingSale, setRecordingSale] = useState(false);

  const previewCost = Number(costPriceInput) || 0;
  const previewRetailPrice = Math.round(previewCost * 1.3 * 100) / 100;
  const previewProfit = Math.round((previewRetailPrice - previewCost) * 100) / 100;

  const loadQueueFromStorage = useCallback(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setQueuedSales(parsed);
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const saveQueueToStorage = (nextQueue: QueuedPosSale[]) => {
    setQueuedSales(nextQueue);
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(nextQueue));
    } catch {
      // Ignore storage write errors
    }
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: prodData, error: prodErr }, { data: rxData, error: rxErr }] =
        await Promise.all([
          supabase.from('products').select('*').order('name', { ascending: true }),
          supabase
            .from('prescriptions')
            .select('*')
            .order('created_at', { ascending: false }),
        ]);

      if (!prodErr && prodData) setProducts(prodData);
      if (!rxErr && rxData) setPrescriptions(rxData);
    } catch {
      // Keep current state if network is unavailable
    } finally {
      setLoading(false);
    }
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    let currentQueue: QueuedPosSale[] = [];
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      currentQueue = raw ? JSON.parse(raw) : [];
    } catch {
      return;
    }
    if (!Array.isArray(currentQueue) || currentQueue.length === 0) return;

    const remaining: QueuedPosSale[] = [];
    let syncedCount = 0;

    for (const sale of currentQueue) {
      const { error } = await supabase.from('orders').insert([
        {
          customer_name: sale.customerName,
          customer_phone: sale.customerPhone,
          delivery_address: '8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria (Walk-in POS)',
          delivery_zone: 'Walk-in Counter POS',
          items: sale.items,
          subtotal: sale.totalAmount,
          delivery_fee: 0,
          total_amount: sale.totalAmount,
          payment_method: sale.paymentMethod,
          payment_status: 'PAID',
          order_status: 'COMPLETED',
        },
      ]);

      if (error) {
        remaining.push(sale);
      } else {
        syncedCount += 1;
      }
    }

    saveQueueToStorage(remaining);
    if (syncedCount > 0) {
      setStatusMessage(`Synced ${syncedCount} offline POS sale(s) to Supabase.`);
      fetchData();
    }
  }, [fetchData]);

  useEffect(() => {
    loadQueueFromStorage();
    fetchData();

    const updateNetworkStatus = () => {
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
      setIsOnline(online);
      if (online) {
        syncOfflineQueue();
      }
    };

    updateNetworkStatus();
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    return () => {
      window.removeEventListener('online', updateNetworkStatus);
      window.removeEventListener('offline', updateNetworkStatus);
    };
  }, [fetchData, loadQueueFromStorage, syncOfflineQueue]);

  const handleAddDrug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drugName.trim() || previewCost <= 0) return;
    setSavingDrug(true);
    setStatusMessage(null);

    const stockQty = Math.max(0, parseInt(stockInput, 10) || 0);
    const computedRetail = Math.round(previewCost * 1.3 * 100) / 100;

    try {
      const { error } = await supabase.from('products').insert([
        {
          name: drugName.trim(),
          category: drugCategory,
          cost_price: previewCost,
          retail_price: computedRetail,
          price: computedRetail,
          stock: stockQty,
          requires_prescription: requiresRx,
        },
      ]);

      if (error) {
        setStatusMessage(`Could not save drug: ${error.message}`);
      } else {
        setStatusMessage(
          `Saved "${drugName.trim()}" — Cost ₦${previewCost.toLocaleString()} → 30% Retail ₦${computedRetail.toLocaleString()}`
        );
        setDrugName('');
        setCostPriceInput('');
        setStockInput('20');
        setRequiresRx(false);
        fetchData();
      }
    } finally {
      setSavingDrug(false);
    }
  };

  const filteredPosProducts = useMemo(() => {
    return products.filter((p) =>
      p.name.toLowerCase().includes(posSearch.toLowerCase())
    );
  }, [products, posSearch]);

  const addPosItem = (product: Product) => {
    setPosCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const posTotal = posCart.reduce((sum, item) => {
    const unit =
      item.product.retail_price ??
      Math.round(Number(item.product.cost_price || 0) * 1.3 * 100) / 100;
    return sum + unit * item.quantity;
  }, 0);

  const handleRecordPosSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posCart.length === 0) return;
    setRecordingSale(true);
    setStatusMessage(null);

    const formattedItems = posCart.map((item) => {
      const unit =
        item.product.retail_price ??
        Math.round(Number(item.product.cost_price || 0) * 1.3 * 100) / 100;
      return {
        product_id: item.product.id,
        name: item.product.name,
        unit_price: unit,
        quantity: item.quantity,
      };
    });

    const salePayload: QueuedPosSale = {
      queueId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      customerName: posCustomerName.trim() || 'Walk-in Customer',
      customerPhone: posCustomerPhone.trim(),
      paymentMethod: posPaymentMethod,
      items: formattedItems,
      totalAmount: posTotal,
    };

    try {
      if (!navigator.onLine) {
        saveQueueToStorage([...queuedSales, salePayload]);
        setStatusMessage('Offline: POS sale queued locally and will sync automatically.');
        setPosCart([]);
        return;
      }

      const { error } = await supabase.from('orders').insert([
        {
          customer_name: salePayload.customerName,
          customer_phone: salePayload.customerPhone,
          delivery_address: '8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria (Walk-in POS)',
          delivery_zone: 'Walk-in Counter POS',
          items: salePayload.items,
          subtotal: salePayload.totalAmount,
          delivery_fee: 0,
          total_amount: salePayload.totalAmount,
          payment_method: salePayload.paymentMethod,
          payment_status: 'PAID',
          order_status: 'COMPLETED',
        },
      ]);

      if (error) {
        saveQueueToStorage([...queuedSales, salePayload]);
        setStatusMessage('Server unreachable: POS sale saved to offline queue.');
      } else {
        setStatusMessage(`POS sale of ₦${posTotal.toLocaleString()} recorded.`);
        fetchData();
      }
      setPosCart([]);
    } finally {
      setRecordingSale(false);
    }
  };

  const handlePrescriptionDecision = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setStatusMessage(null);
    const { error } = await supabase
      .from('prescriptions')
      .update({ status: decision })
      .eq('id', id);

    if (error) {
      setStatusMessage(`Failed to update prescription: ${error.message}`);
    } else {
      setStatusMessage(`Prescription marked ${decision}.`);
      setPrescriptions((prev) =>
        prev.map((rx) => (rx.id === id ? { ...rx, status: decision } : rx))
      );
    }
  };

  const exportInventoryCsv = () => {
    const headers = [
      'ID',
      'Name',
      'Category',
      'Cost Price (NGN)',
      '30% Retail Price (NGN)',
      'Stock',
      'Rx Required',
    ];
    const rows = products.map((p) => {
      const cost = Number(p.cost_price || 0);
      const retail = p.retail_price ?? Math.round(cost * 1.3 * 100) / 100;
      return [
        p.id,
        `"${(p.name || '').replace(/"/g, '""')}"`,
        `"${(p.category || '').replace(/"/g, '""')}"`,
        cost,
        retail,
        p.stock,
        p.requires_prescription ? 'Yes' : 'No',
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `rukayyah-pharmacy-inventory-${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-emerald-900 text-white shadow">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div>
            <h1 className="text-xl font-bold">
              Rukayyah Pharmacy — Admin, 30% Pricing &amp; Counter POS
            </h1>
            <p className="text-xs text-emerald-200">
              8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span
              className={`rounded-full px-3 py-1 ${
                isOnline ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'
              }`}
            >
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>
            <span className="rounded-full bg-emerald-800 px-3 py-1">
              Queued POS Sales: {queuedSales.length}
            </span>
            {queuedSales.length > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                className="rounded-full bg-white px-3 py-1 text-emerald-900 hover:bg-emerald-50"
              >
                Sync Now
              </button>
            )}
            <button
              type="button"
              onClick={exportInventoryCsv}
              className="rounded-full border border-emerald-300 px-3 py-1 text-white hover:bg-emerald-800"
            >
              Export CSV
            </button>
          </div>
        </div>
      </header>

      {statusMessage && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 text-center text-xs font-semibold text-emerald-950">
          {statusMessage}
        </div>
      )}

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-8 lg:grid-cols-2 sm:px-6">
        {/* 1. Add Drug with Automatic 30% Markup Preview */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">
            Add Inventory Item (30% Markup Preview)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Retail price automatically previews at cost_price × 1.30
          </p>

          <form onSubmit={handleAddDrug} className="mt-4 space-y-3">
            <input
              type="text"
              required
              placeholder="Drug / Product Name (e.g. Cefuroxime 500mg Tabs)"
              value={drugName}
              onChange={(e) => setDrugName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Category"
                value={drugCategory}
                onChange={(e) => setDrugCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <input
                type="number"
                required
                min="0"
                step="0.01"
                placeholder="Cost Price (₦)"
                value={costPriceInput}
                onChange={(e) => setCostPriceInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
              <div className="flex justify-between text-slate-700">
                <span>Cost Price:</span>
                <span className="font-semibold">₦{previewCost.toLocaleString()}</span>
              </div>
              <div className="mt-1 flex justify-between text-slate-700">
                <span>30% Markup Amount:</span>
                <span className="font-semibold text-emerald-800">
                  +₦{previewProfit.toLocaleString()}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between border-t border-emerald-200 pt-1.5 text-sm font-extrabold text-slate-900">
                <span>Calculated Retail Price (× 1.30):</span>
                <span>₦{previewRetailPrice.toLocaleString()}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <span>Opening Stock:</span>
                <input
                  type="number"
                  min="0"
                  value={stockInput}
                  onChange={(e) => setStockInput(e.target.value)}
                  className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={requiresRx}
                  onChange={(e) => setRequiresRx(e.target.checked)}
                />
                Prescription Required (Rx)
              </label>
            </div>

            <button
              type="submit"
              disabled={savingDrug}
              className="w-full rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:bg-slate-300"
            >
              {savingDrug ? 'Saving Drug...' : 'Save Drug to Inventory'}
            </button>
          </form>
        </section>

        {/* 2. Offline-First Samaru Counter POS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">
            Samaru Counter POS (Offline-Capable)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Records walk-in sales and queues locally if internet drops
          </p>

          <input
            type="text"
            placeholder="Search drug for counter sale..."
            value={posSearch}
            onChange={(e) => setPosSearch(e.target.value)}
            className="mt-4 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />

          <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-2">
            {loading ? (
              <p className="p-2 text-xs text-slate-400">Loading products...</p>
            ) : filteredPosProducts.length === 0 ? (
              <p className="p-2 text-xs text-slate-400">No matching drugs found.</p>
            ) : (
              filteredPosProducts.map((prod) => {
                const unitPrice =
                  prod.retail_price ??
                  Math.round(Number(prod.cost_price || 0) * 1.3 * 100) / 100;
                return (
                  <div
                    key={prod.id}
                    className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs shadow-2xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">{prod.name}</p>
                      <p className="text-slate-500">
                        ₦{unitPrice.toLocaleString()} • Stock: {prod.stock}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addPosItem(prod)}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                    >
                      + Add
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleRecordPosSale} className="mt-4 space-y-3">
            <div className="space-y-1.5">
              {posCart.map((item) => {
                const unit =
                  item.product.retail_price ??
                  Math.round(Number(item.product.cost_price || 0) * 1.3 * 100) / 100;
                return (
                  <div
                    key={item.product.id}
                    className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2 text-xs"
                  >
                    <span className="font-medium">
                      {item.product.name} × {item.quantity}
                    </span>
                    <span className="font-bold">
                      ₦{(unit * item.quantity).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Customer Name"
                value={posCustomerName}
                onChange={(e) => setPosCustomerName(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Phone (Optional)"
                value={posCustomerPhone}
                onChange={(e) => setPosCustomerPhone(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <select
              value={posPaymentMethod}
              onChange={(e) => setPosPaymentMethod(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="Cash at Counter">Cash at Counter</option>
              <option value="POS Terminal / Card">POS Terminal / Card</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-sm font-extrabold">
              <span>Counter Total:</span>
              <span>₦{posTotal.toLocaleString()}</span>
            </div>

            <button
              type="submit"
              disabled={posCart.length === 0 || recordingSale}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:bg-slate-300"
            >
              {recordingSale ? 'Recording Sale...' : 'Complete Counter Sale'}
            </button>
          </form>
        </section>

        {/* 3. Prescription Review & Approval */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <h2 className="text-lg font-bold text-slate-900">
            Uploaded Prescriptions Queue
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Review patient prescription uploads and approve or reject before dispensing
          </p>

          <div className="mt-4 space-y-3">
            {prescriptions.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-400">
                No prescription records found yet.
              </p>
            ) : (
              prescriptions.map((rx) => (
                <div
                  key={rx.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 text-xs"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {rx.patient_name || 'Patient'} •{' '}
                      <span className="font-normal text-slate-600">
                        {rx.patient_phone || 'No phone'}
                      </span>
                    </p>
                    <p className="mt-1 text-slate-600">
                      Status: <strong className="uppercase">{rx.status}</strong>
                      {rx.notes ? ` — ${rx.notes}` : ''}
                    </p>
                    {(rx.file_url || rx.file_path) && (
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        File: {rx.file_url || rx.file_path}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePrescriptionDecision(rx.id, 'APPROVED')}
                      className="rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-800"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrescriptionDecision(rx.id, 'REJECTED')}
                      className="rounded-lg bg-rose-600 px-3.5 py-2 font-semibold text-white hover:bg-rose-700"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}