'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  Wifi,
  WifiOff,
  Download,
  CheckCircle2,
  XCircle,
  Plus,
  ShoppingCart,
  FileText,
  Package,
} from 'lucide-react';

interface Product {
  id: string;
  sku: string;
  name: string;
  generic_name: string | null;
  category: string;
  requires_prescription: boolean;
  cost_price: number;
  retail_price: number;
  stock_qty: number;
  reorder_level: number;
  batch_number: string | null;
  expiry_date: string | null;
}

interface Prescription {
  id: string;
  customer_name: string;
  customer_phone: string;
  file_url: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  pharmacist_notes: string | null;
  created_at: string;
}

interface PosCartItem {
  product: Product;
  qty: number;
}

interface OfflinePosSale {
  offline_ref: string;
  customer_name: string;
  customer_phone: string;
  payment_gateway: 'POS_CASH_TRANSFER';
  items: { product_id: string; quantity: number; unit_cost_price: number; unit_retail_price: number }[];
  total_amount: number;
  created_at: string;
}

const OFFLINE_QUEUE_KEY = 'rukayyah_pos_offline_queue_v1';

export default function AdminPosPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflinePosSale[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Add Product Form State (30% Auto-Markup)
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [category, setCategory] = useState('Analgesics');
  const [costPrice, setCostPrice] = useState('');
  const [stockQty, setStockQty] = useState('25');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [requiresRx, setRequiresRx] = useState(false);

  // POS State
  const [posCart, setPosCart] = useState<PosCartItem[]>([]);
  const [posCustomerName, setPosCustomerName] = useState('Walk-in Customer');
  const [posCustomerPhone, setPosCustomerPhone] = useState('+2348000000000');

  const computedRetailPrice = useMemo(() => {
    const cost = parseFloat(costPrice);
    if (Number.isNaN(cost) || cost < 0) return 0;
    return Number((cost * 1.3).toFixed(2));
  }, [costPrice]);

  const loadData = useCallback(async () => {
    const [{ data: prodData }, { data: rxData }] = await Promise.all([
      supabase.from('products').select('*').order('name', { ascending: true }),
      supabase.from('prescriptions').select('*').order('created_at', { ascending: false }),
    ]);
    if (prodData) setProducts(prodData);
    if (rxData) setPrescriptions(rxData);
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const queue: OfflinePosSale[] = raw ? JSON.parse(raw) : [];
    if (queue.length === 0) return;

    const remaining: OfflinePosSale[] = [];
    for (const sale of queue) {
      const { data: orderRow, error: orderErr } = await supabase
        .from('orders')
        .insert({
          order_ref: sale.offline_ref,
          customer_name: sale.customer_name,
          customer_phone: sale.customer_phone,
          channel: 'POS_STORE',
          delivery_zone: 'WALK_IN',
          delivery_address: '8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria',
          subtotal_amount: sale.total_amount,
          delivery_fee: 0,
          total_amount: sale.total_amount,
          payment_gateway: 'POS_CASH_TRANSFER',
          payment_status: 'PAID',
          fulfilment_status: 'COMPLETED_POS',
          stock_deducted: false,
        })
        .select('id')
        .single();

      if (orderErr || !orderRow) {
        remaining.push(sale);
        continue;
      }

      const itemsPayload = sale.items.map((it) => ({
        order_id: orderRow.id,
        product_id: it.product_id,
        quantity: it.quantity,
        unit_cost_price: it.unit_cost_price,
        unit_retail_price: it.unit_retail_price,
      }));

      const { error: itemsErr } = await supabase.from('order_items').insert(itemsPayload);
      if (itemsErr) {
        remaining.push(sale);
      } else {
        // Re-trigger stock deduction after items are inserted
        await supabase
          .from('orders')
          .update({ stock_deducted: false, payment_status: 'PAID' })
          .eq('id', orderRow.id);
      }
    }

    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    setOfflineQueue(remaining);
    await loadData();
    if (remaining.length === 0) {
      setStatusMessage('Offline POS sales synced to Supabase and stock updated.');
    }
  }, [loadData]);

  useEffect(() => {
    const savedQueue = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (savedQueue) setOfflineQueue(JSON.parse(savedQueue));
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    loadData();

    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadData, syncOfflineQueue]);

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cost = parseFloat(costPrice);
    const qty = parseInt(stockQty, 10);
    if (!sku.trim() || !name.trim() || Number.isNaN(cost) || Number.isNaN(qty)) return;

    const { error } = await supabase.from('products').insert({
      sku: sku.trim().toUpperCase(),
      name: name.trim(),
      generic_name: genericName.trim() || null,
      category,
      cost_price: cost,
      stock_qty: qty,
      batch_number: batchNumber.trim() || null,
      expiry_date: expiryDate || null,
      requires_prescription: requiresRx,
    });

    if (error) {
      setStatusMessage(`Error adding product: ${error.message}`);
    } else {
      setSku('');
      setName('');
      setGenericName('');
      setCostPrice('');
      setBatchNumber('');
      setExpiryDate('');
      setRequiresRx(false);
      setStatusMessage(`Added product with automatic 30% markup (₦${computedRetailPrice.toLocaleString()}).`);
      await loadData();
    }
  };

  const addToPosCart = (product: Product) => {
    if (product.stock_qty <= 0) return;
    setPosCart((prev) => {
      const found = prev.find((i) => i.product.id === product.id);
      if (found) {
        if (found.qty >= product.stock_qty) return prev;
        return prev.map((i) => (i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { product, qty: 1 }];
    });
  };

  const posTotal = posCart.reduce((sum, item) => sum + item.product.retail_price * item.qty, 0);

  const handlePosCheckout = async () => {
    if (posCart.length === 0) return;
    const sale: OfflinePosSale = {
      offline_ref: `POS-${Date.now().toString().slice(-7)}`,
      customer_name: posCustomerName.trim() || 'Walk-in Customer',
      customer_phone: posCustomerPhone.trim() || '+2348000000000',
      payment_gateway: 'POS_CASH_TRANSFER',
      items: posCart.map((c) => ({
        product_id: c.product.id,
        quantity: c.qty,
        unit_cost_price: c.product.cost_price,
        unit_retail_price: c.product.retail_price,
      })),
      total_amount: posTotal,
      created_at: new Date().toISOString(),
    };

    if (!isOnline) {
      const updatedQueue = [...offlineQueue, sale];
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(updatedQueue));
      setOfflineQueue(updatedQueue);
      setPosCart([]);
      setStatusMessage(`Offline mode: Saved ${sale.offline_ref} locally. Will sync when online.`);
      return;
    }

    const { data: orderRow, error: orderErr } = await supabase
      .from('orders')
      .insert({
        order_ref: sale.offline_ref,
        customer_name: sale.customer_name,
        customer_phone: sale.customer_phone,
        channel: 'POS_STORE',
        delivery_zone: 'WALK_IN',
        delivery_address: '8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria',
        subtotal_amount: sale.total_amount,
        delivery_fee: 0,
        total_amount: sale.total_amount,
        payment_gateway: 'POS_CASH_TRANSFER',
        payment_status: 'PAID',
        fulfilment_status: 'COMPLETED_POS',
        stock_deducted: false,
      })
      .select('id')
      .single();

    if (orderErr || !orderRow) {
      setStatusMessage(`POS order error: ${orderErr?.message}`);
      return;
    }

    await supabase.from('order_items').insert(
      sale.items.map((it) => ({
        order_id: orderRow.id,
        product_id: it.product_id,
        quantity: it.quantity,
        unit_cost_price: it.unit_cost_price,
        unit_retail_price: it.unit_retail_price,
      }))
    );

    await supabase
      .from('orders')
      .update({ stock_deducted: false, payment_status: 'PAID' })
      .eq('id', orderRow.id);

    setPosCart([]);
    setStatusMessage(`Completed POS sale ${sale.offline_ref} (₦${sale.total_amount.toLocaleString()}).`);
    await loadData();
  };

  const handlePrescriptionStatus = async (
    id: string,
    status: 'APPROVED' | 'REJECTED',
    notes: string
  ) => {
    const { error } = await supabase
      .from('prescriptions')
      .update({
        status,
        pharmacist_notes: notes || null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (!error) {
      setStatusMessage(`Prescription marked as ${status}.`);
      await loadData();
    }
  };

  const exportInventoryCsv = () => {
    const headers = [
      'SKU',
      'Name',
      'Generic Name',
      'Category',
      'Cost Price (NGN)',
      'Retail Price +30% (NGN)',
      'Unit Markup (NGN)',
      'Stock Qty',
      'Batch',
      'Expiry Date',
    ];
    const rows = products.map((p) => {
      const markup = (Number(p.retail_price) - Number(p.cost_price)).toFixed(2);
      return [
        p.sku,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${(p.generic_name || '').replace(/"/g, '""')}"`,
        p.category,
        p.cost_price,
        p.retail_price,
        markup,
        p.stock_qty,
        p.batch_number || '',
        p.expiry_date || '',
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `rukayyah-pharmacy-inventory-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold">Rukayyah Pharmacy — Admin & Samaru POS</h1>
            <p className="text-xs text-slate-500">
              8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria • Automatic 30% Markup & CSV Reporting
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const next = !isOnline;
                setIsOnline(next);
                if (next) syncOfflineQueue();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-900 border-amber-300'
              }`}
            >
              {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              {isOnline ? 'POS Online' : `POS Offline (${offlineQueue.length} queued)`}
            </button>

            <button
              type="button"
              onClick={exportInventoryCsv}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              Export Inventory CSV
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm px-4 py-3 rounded-xl">
            {statusMessage}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Add Stock with 30% Markup */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-base flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-700" />
              Add Inventory (30% Automatic Markup)
            </h2>

            <form onSubmit={handleAddProduct} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="SKU (e.g., RUK-IBU-400)"
                className="border border-slate-300 rounded-lg px-3 py-2"
              />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Product Name"
                className="border border-slate-300 rounded-lg px-3 py-2"
              />
              <input
                type="text"
                value={genericName}
                onChange={(e) => setGenericName(e.target.value)}
                placeholder="Generic Name (optional)"
                className="border border-slate-300 rounded-lg px-3 py-2"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-2"
              >
                <option value="Analgesics">Analgesics</option>
                <option value="Antibiotics">Antibiotics</option>
                <option value="Antimalarials">Antimalarials</option>
                <option value="Hydration">Hydration</option>
                <option value="Supplements">Supplements</option>
              </select>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="Cost Price (₦)"
                className="border border-slate-300 rounded-lg px-3 py-2"
              />
              <div className="border border-emerald-200 bg-emerald-50 rounded-lg px-3 py-2 flex items-center justify-between">
                <span className="text-xs text-emerald-900">Retail (+30%):</span>
                <span className="font-bold text-emerald-900">
                  ₦{computedRetailPrice.toLocaleString()}
                </span>
              </div>
              <input
                type="number"
                min="0"
                required
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                placeholder="Stock Qty"
                className="border border-slate-300 rounded-lg px-3 py-2"
              />
              <input
                type="text"
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="Batch Number"
                className="border border-slate-300 rounded-lg px-3 py-2"
              />
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-2"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700 px-1">
                <input
                  type="checkbox"
                  checked={requiresRx}
                  onChange={(e) => setRequiresRx(e.target.checked)}
                />
                Requires Prescription (POM)
              </label>

              <button
                type="submit"
                className="sm:col-span-2 py-2.5 rounded-lg bg-emerald-800 text-white font-medium hover:bg-emerald-900 flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Save Drug to Inventory
              </button>
            </form>
          </section>

          {/* Samaru Store Offline-First POS */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-base flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-emerald-700" />
              Samaru Store Counter POS
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              <input
                type="text"
                value={posCustomerName}
                onChange={(e) => setPosCustomerName(e.target.value)}
                placeholder="Customer Name"
                className="border border-slate-300 rounded-lg px-3 py-1.5"
              />
              <input
                type="text"
                value={posCustomerPhone}
                onChange={(e) => setPosCustomerPhone(e.target.value)}
                placeholder="Customer Phone"
                className="border border-slate-300 rounded-lg px-3 py-1.5"
              />
            </div>

            <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y text-sm">
              {products.map((p) => (
                <div key={p.id} className="px-3 py-2 flex items-center justify-between">
                  <div>
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      ₦{Number(p.retail_price).toLocaleString()} • Stock: {p.stock_qty}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={p.stock_qty <= 0}
                    onClick={() => addToPosCart(p)}
                    className="px-2.5 py-1 rounded bg-slate-900 text-white text-xs disabled:bg-slate-300"
                  >
                    + Add
                  </button>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2 text-sm">
              {posCart.map(({ product, qty }) => (
                <div key={product.id} className="flex justify-between">
                  <span>
                    {product.name} × {qty}
                  </span>
                  <span className="font-medium">
                    ₦{(product.retail_price * qty).toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="flex justify-between font-bold text-base pt-2">
                <span>Counter Total</span>
                <span>₦{posTotal.toLocaleString()}</span>
              </div>
              <button
                type="button"
                disabled={posCart.length === 0}
                onClick={handlePosCheckout}
                className="w-full py-2.5 rounded-lg bg-emerald-800 text-white font-medium hover:bg-emerald-900 disabled:bg-slate-300"
              >
                {isOnline ? 'Complete POS Sale' : 'Queue POS Sale Offline'}
              </button>
            </div>
          </section>
        </div>

        {/* Prescription Review Queue */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-semibold text-base flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-700" />
            Prescription Verification Queue ({prescriptions.length})
          </h2>

          <div className="divide-y text-sm">
            {prescriptions.map((rx) => (
              <div key={rx.id} className="py-3 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-semibold">
                    {rx.customer_name} • <span className="text-slate-500">{rx.customer_phone}</span>
                  </p>
                  <a
                    href={rx.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-emerald-700 underline"
                  >
                    View Uploaded Prescription File
                  </a>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100">
                    {rx.status}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handlePrescriptionStatus(rx.id, 'APPROVED', 'Verified by Pharmacist')
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handlePrescriptionStatus(rx.id, 'REJECTED', 'Unclear or incomplete prescription')
                    }
                    className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs flex items-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
            {prescriptions.length === 0 && (
              <p className="text-sm text-slate-500 py-4">No prescriptions uploaded yet.</p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}