'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Search,
  ShoppingCart,
  ShieldCheck,
  MapPin,
  Pill,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Building2,
  Lock,
  BadgeCheck,
  Snowflake,
  Store,
  Upload,
  LayoutDashboard,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';

interface Product {
  id: string;
  sku: string;
  nafdac_reg_no: string;
  name: string;
  generic_name: string | null;
  category: string;
  pack_size: string;
  requires_prescription: boolean;
  is_controlled: boolean;
  cold_chain_required: boolean;
  cold_chain_fee: number;
  cost_price: number;
  retail_price: number;
  stock_qty: number;
  batch_number: string;
  expiry_date: string;
  counselling_notes: string | null;
}

type RxLookupStatus =
  | 'IDLE'
  | 'CHECKING'
  | 'APPROVED'
  | 'PENDING_REVIEW'
  | 'DISPENSED'
  | 'MISSING';

const ZARIA_AREAS = [
  'Samaru (ABU Main Campus / Market)',
  'Sabon Gari, Zaria',
  'PZ / Kwangila Axis',
  'GRA Zaria',
  'Kongo (ABU Kongo Campus)',
  'Tudun Wada, Zaria',
  'Wusasa, Zaria',
];

const NORTHERN_STATES = [
  'Kaduna (Kaduna Metropolis)',
  'Kano State',
  'Katsina State',
  'Sokoto State',
  'Gusau (Zamfara State)',
  'Abuja (FCT)',
  'Jos (Plateau State)',
  'Bauchi State',
];

const formatNaira = (amount: number) =>
  '₦' + Number(amount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 });

export default function StorefrontPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [cart, setCart] = useState<{ product: Product; qty: number }[]>([]);
  const cartHydratedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || cartHydratedRef.current) return;
    cartHydratedRef.current = true;
    try {
      const saved = window.localStorage.getItem('rukayyah_cart_snapshot_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCart(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !cartHydratedRef.current) return;
    try {
      window.localStorage.setItem('rukayyah_cart_snapshot_v1', JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const [deliveryZone, setDeliveryZone] = useState<'ZARIA_RAPID' | 'NORTHERN_SAME_DAY'>('ZARIA_RAPID');
  const [selectedArea, setSelectedArea] = useState(ZARIA_AREAS[0]);
  const [streetAddress, setStreetAddress] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  const [rxCodeInput, setRxCodeInput] = useState('');
  const [rxStatus, setRxStatus] = useState<RxLookupStatus>('IDLE');
  const [rxMessage, setRxMessage] = useState('');
  const [verifiedPrescriptionId, setVerifiedPrescriptionId] = useState<string | null>(null);
  const [resumedRxCode, setResumedRxCode] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rxFromUrl = (params.get('rx') || '').trim().toUpperCase();
    if (!rxFromUrl) return;
    setRxCodeInput(rxFromUrl);
    setResumedRxCode(rxFromUrl);
    if (cart.length > 0) {
      setCartDrawerOpen(true);
    }
  }, [cart.length]);

  const [paymentGateway, setPaymentGateway] = useState<'PAYSTACK' | 'FLUTTERWAVE'>('PAYSTACK');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    order_ref: string;
    total_amount: number;
    delivery_otp: string;
  } | null>(null);
  const [toast, setToast] = useState<{ title: string; message: string; isError?: boolean } | null>(null);

  const showToast = (title: string, message: string, isError = false) => {
    setToast({ title, message, isError });
    setTimeout(() => setToast(null), 5000);
  };

  const fetchProducts = async () => {
    setLoading(true);
    setErrorMsg(null);
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (error) {
      setErrorMsg(`Could not load catalog: ${error.message}`);
    } else {
      setProducts((data || []) as Product[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category)));
    return ['All', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const catMatch = selectedCategory === 'All' || p.category === selectedCategory;
      const queryMatch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.generic_name || '').toLowerCase().includes(q) ||
        p.nafdac_reg_no.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q);
      return catMatch && queryMatch;
    });
  }, [products, selectedCategory, searchQuery]);

  const addToCart = (product: Product) => {
    if (product.is_controlled) {
      showToast(
        'In-Store Only (PCN Reg. 24)',
        `${product.name} is a Controlled Medicine and cannot be sold or delivered online. Visit 8/9 Sokoto Road, Samaru.`,
        true
      );
      return;
    }
    if (product.stock_qty <= 0) return;

    setCart((prev) => {
      const found = prev.find((i) => i.product.id === product.id);
      if (found) {
        if (found.qty >= product.stock_qty) return prev;
        return prev.map((i) => (i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { product, qty: 1 }];
    });
    showToast('Added to Cart', `${product.name} added.`);
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const next = item.qty + delta;
          if (next <= 0) return null;
          if (next > item.product.stock_qty) return item;
          return { ...item, qty: next };
        })
        .filter((item): item is { product: Product; qty: number } => item !== null)
    );
  };

  const hasPom = useMemo(() => cart.some((i) => i.product.requires_prescription), [cart]);
  const hasColdChain = useMemo(() => cart.some((i) => i.product.cold_chain_required), [cart]);

  useEffect(() => {
    if (!hasPom) {
      setRxStatus('IDLE');
      setRxMessage('');
      setVerifiedPrescriptionId(null);
    }
  }, [hasPom]);

  const subtotal = useMemo(
    () => cart.reduce((s, i) => s + Number(i.product.retail_price) * i.qty, 0),
    [cart]
  );

  const coldChainFee = useMemo(
    () =>
      cart.reduce(
        (s, i) =>
          s + (i.product.cold_chain_required ? Number(i.product.cold_chain_fee || 0) * i.qty : 0),
        0
      ),
    [cart]
  );

  const deliveryFee = cart.length === 0 ? 0 : deliveryZone === 'ZARIA_RAPID' ? 1000 : 3500;
  const grandTotal = subtotal + coldChainFee + deliveryFee;

  const verifyPrescriptionCode = async (
    rawCode: string
  ): Promise<{ ok: boolean; prescriptionId: string | null; message: string }> => {
    const cleanRx = rawCode.trim().toUpperCase();
    if (!cleanRx) {
      const msg = 'Enter an APPROVED RX-XXXX code or upload a prescription first.';
      setRxStatus('MISSING');
      setRxMessage(msg);
      setVerifiedPrescriptionId(null);
      return { ok: false, prescriptionId: null, message: msg };
    }

    setRxStatus('CHECKING');
    setRxMessage('Checking prescription status...');

    const res = await fetch(`/api/prescriptions/${encodeURIComponent(cleanRx)}`);
    const data = res.ok ? await res.json() : null;

    if (!res.ok || !data) {
      const msg = `No prescription found for ${cleanRx}.`;
      setRxStatus('MISSING');
      setRxMessage(msg);
      setVerifiedPrescriptionId(null);
      return { ok: false, prescriptionId: null, message: msg };
    }

    if (data.status === 'DISPENSED') {
      const msg = `${cleanRx} was already dispensed (${data.dispensed_order_ref || 'used'}).`;
      setRxStatus('DISPENSED');
      setRxMessage(msg);
      setVerifiedPrescriptionId(null);
      return { ok: false, prescriptionId: null, message: msg };
    }

    if (data.status !== 'APPROVED') {
      const msg = `${cleanRx} is currently ${data.status}. Awaiting pharmacist approval.`;
      setRxStatus('PENDING_REVIEW');
      setRxMessage(msg);
      setVerifiedPrescriptionId(null);
      return { ok: false, prescriptionId: null, message: msg };
    }

    const msg = `Approved (${cleanRx}) â€” eligible for POM checkout.`;
    setRxStatus('APPROVED');
    setRxMessage(msg);
    setVerifiedPrescriptionId(data.id);
    return { ok: true, prescriptionId: data.id, message: msg };
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    setSubmitting(true);
    try {
      let prescriptionId: string | null = verifiedPrescriptionId;
      const cleanRx = rxCodeInput.trim().toUpperCase();
      if (cleanRx) {
        const rxRes = await fetch(`/api/prescriptions/${encodeURIComponent(cleanRx)}`);
        const rxJson = await rxRes.json().catch(() => ({}));
        const rxRecord = rxJson?.prescription ?? rxJson;
        if (!rxRes.ok || !rxRecord?.id) {
          throw new Error(rxJson?.error || 'Prescription verification failed.');
        }
        if (rxRecord.status === 'DISPENSED') {
          throw new Error(`${cleanRx} was already dispensed (${rxRecord.dispensed_order_ref || 'used'}).`);
        }
        if (rxRecord.status !== 'APPROVED') {
          throw new Error(`${cleanRx} is currently ${rxRecord.status}. Awaiting pharmacist approval.`);
        }
        prescriptionId = rxRecord.id;
      }

      const orderRef = `RUK-${Math.floor(1000 + Math.random() * 8999)}`;
      const otp = String(Math.floor(1000 + Math.random() * 9000));
      const selectedGateway = paymentGateway || 'PAYSTACK';
      const cleanPhone = String(customerPhone || '').replace(/\D+/g, '') || 'customer';
      const checkoutEmail = `${cleanPhone}@rukayyahpharmacy.com.ng`;

      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_ref: orderRef,
          prescription_id: prescriptionId,
          order: {
            customer_name: customerName.trim(),
            customer_phone: customerPhone.trim(),
            delivery_address: streetAddress.trim(),
            total_amount: grandTotal,
            payment_gateway: selectedGateway,
            payment_status: 'PENDING_PAYMENT',
            fulfilment_status: 'PENDING_PACKING',
            delivery_zone: 'ZARIA_RAPID',
            delivery_fee: Number(deliveryFee || 1000),
            delivery_otp: otp,
            rx_code: cleanRx || null,
          },
          items: cart.map((c) => ({
            product_id: c.product.id,
            product_name: c.product.name,
            quantity: c.qty,
            current_stock: c.product.stock_qty,
            unit_cost_price: c.product.cost_price,
            unit_retail_price: c.product.retail_price,
            cold_chain_fee: c.product.cold_chain_required
              ? Number(c.product.cold_chain_fee || 0) * c.qty
              : 0,
          })),
        }),
      });

      const orderJson = await orderRes.json();
      if (!orderRes.ok || !orderJson?.order?.id) {
        throw new Error(orderJson?.error || 'Could not create order.');
      }

      const payRes = await fetch('/api/paystack/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: checkoutEmail,
          amountNgn: grandTotal,
          orderId: orderJson.order.id,
        }),
      });

      const payJson = await payRes.json();
      if (!payRes.ok || !payJson?.authorization_url) {
        throw new Error(payJson?.error || 'Could not initialize Paystack payment.');
      }

      window.location.assign(payJson.authorization_url);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to process order.';
      showToast('Checkout Error', message, true);
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm">
          <div
            className={`rounded-xl shadow-2xl border p-4 flex items-start gap-3 text-white ${
              toast.isError ? 'bg-rose-950 border-rose-700' : 'bg-emerald-950 border-emerald-700'
            }`}
          >
            <div className="flex-1 min-w-0">
              <p className="text-xs font-extrabold">{toast.title}</p>
              <p className="text-xs mt-0.5 text-slate-200">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="text-slate-300 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* PCN 2026 & SUPERINTENDENT PHARMACIST BAR */}
      <div className="bg-emerald-950 text-emerald-50 text-xs py-2 px-4 border-b border-emerald-800">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-bold text-emerald-300">
            <BadgeCheck className="w-4 h-4 shrink-0" />
            <span>
              Supt. Pharmacist: Pharm. Shittu Muhammed Tajudeen (PCN Reg: 023537 • Licence: KAD20261BD45)
            </span>
          </div>
          <span className="text-emerald-200">
            Rukayyah Pharmaceutical Ltd. • Premises Cert: KAD2026A9D557
          </span>
        </div>
      </div>

      {/* STOREFRONT HEADER */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-800 text-white flex items-center justify-center">
              <Pill className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-extrabold text-slate-900">Rukayyah Pharmacy</h1>
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> 100% Prepaid Only
                </span>
              </div>
              <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria</span>
              </p>
            </div>
          </div>

          {resumedRxCode && (
            <div className="w-full mb-2.5 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                Resuming with prescription <strong className="font-mono">{resumedRxCode}</strong>. Add items or open checkout to verify.
              </span>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold"
              >
                Open Checkout
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/prescription"
              className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-700" /> Upload Prescription
            </Link>
            <Link
              href="/admin"
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <LayoutDashboard className="w-3.5 h-3.5 text-emerald-400" /> Pharmacist Admin
            </Link>
          </div>
        </div>
      </header>

            {/* Floating Cart & Checkout Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-4 inset-x-0 z-40 px-4 pointer-events-none">
          <div className="max-w-5xl mx-auto pointer-events-auto bg-emerald-950 text-white border border-emerald-700/80 rounded-2xl shadow-2xl px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-800 flex items-center justify-center shrink-0 font-extrabold text-sm">
                {cart.reduce((s, i) => s + i.qty, 0)}
              </div>
              <div className="min-w-0">
                <div className="text-xs uppercase tracking-wider text-emerald-300 font-bold">
                  Cart Ready • {deliveryZone === 'ZARIA_RAPID' ? 'Zaria Rapid' : 'Nationwide'}
                </div>
                <div className="text-sm font-extrabold truncate">
                  Subtotal ₦{subtotal.toLocaleString('en-NG')} + Fee ₦{deliveryFee.toLocaleString('en-NG')} = ₦{(subtotal + deliveryFee).toLocaleString('en-NG')}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCartDrawerOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-emerald-950 font-extrabold text-xs sm:text-sm transition"
              >
                Review & Pay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over Cart & Checkout Drawer */}
      {cartDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            <div className="px-5 py-4 bg-emerald-950 text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold">Your Cart & Checkout</h2>
                <p className="text-xs text-emerald-200">{cart.reduce((s, i) => s + i.qty, 0)} item(s) • Paystack Prepaid</p>
              </div>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-xs font-bold"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {cart.map((item) => (
                <div key={item.product.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">{item.product.name}</div>
                    <div className="text-xs text-slate-500">
                      ₦{Number(item.product.retail_price).toLocaleString('en-NG')} Ã— {item.qty}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, -1)}
                      className="w-7 h-7 rounded-lg bg-white border border-slate-300 font-bold text-slate-800"
                    >
                      -
                    </button>
                    <span className="w-6 text-center text-xs font-extrabold">{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => addToCart(item.product)}
                      className="w-7 h-7 rounded-lg bg-emerald-900 text-white font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="p-5 border-t border-slate-200 bg-white space-y-3">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Delivery ({deliveryZone === 'ZARIA_RAPID' ? 'Zaria Rapid' : 'Nationwide'})</span>
                <span className="font-bold">₦{deliveryFee.toLocaleString('en-NG')}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-slate-900">
                <span>Total Due</span>
                <span>₦{(subtotal + deliveryFee).toLocaleString('en-NG')}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCartDrawerOpen(false);
                  const el = document.getElementById('checkout-panel');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className="w-full py-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white font-extrabold text-sm"
              >
                Continue to Checkout Form
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN CATALOG + PREPAID CHECKOUT */}
      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* LEFT 2 COLUMNS */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <label className="block text-xs font-extrabold text-slate-700">
                Shortlist Medicines As You Type
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by brand name, generic ingredient, SKU, or NAFDAC Reg No..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap ${
                      selectedCategory === cat
                        ? 'bg-emerald-800 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {errorMsg && (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            {loading ? (
              <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
                Loading live Samaru pharmacy inventory...
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredProducts.map((product) => {
                  const outOfStock = product.stock_qty <= 0;
                  return (
                    <div
                      key={product.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-bold mb-2">
                          <span className="uppercase tracking-wider text-slate-500">
                            {product.category}
                          </span>
                          <span className="font-mono text-slate-500">{product.sku}</span>
                        </div>

                        <h3 className="text-sm font-extrabold text-slate-900">{product.name}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Generic: {product.generic_name || product.name}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">
                            {product.stock_qty} in stock
                          </span>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            NAFDAC: {product.nafdac_reg_no}
                          </span>
                          {product.is_controlled && (
                            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded bg-rose-100 text-rose-900 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" /> In-Store Only (PCN Reg. 24)
                            </span>
                          )}
                          {product.requires_prescription && !product.is_controlled && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                              Prescription Required
                            </span>
                          )}
                          {product.cold_chain_required && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-sky-100 text-sky-900 inline-flex items-center gap-1">
                              <Snowflake className="w-3 h-3" /> Cold +{formatNaira(product.cold_chain_fee)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-base font-extrabold text-slate-900">
                          {formatNaira(product.retail_price)}
                        </span>

                        {product.is_controlled ? (
                          <button
                            type="button"
                            onClick={() => addToCart(product)}
                            className="px-3 py-2 rounded-xl bg-rose-50 text-rose-900 border border-rose-200 text-xs font-extrabold inline-flex items-center gap-1"
                          >
                            <Store className="w-3.5 h-3.5" /> In-Store Only
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => {
                              addToCart(product);
                              setSearchQuery('');
                            }}
                            className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold"
                          >
                            Add to Cart
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: PREPAID CHECKOUT */}
          <aside className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 lg:sticky lg:top-24">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-emerald-700" />
                <span>Prepaid Order Checkout</span>
              </h2>
              <span className="text-[11px] font-bold text-rose-700">No Pay on Delivery</span>
            </div>

            {confirmedOrder ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-2">
                <p className="font-extrabold text-emerald-950 text-sm">
                  Prepaid Order Confirmed ({confirmedOrder.order_ref})
                </p>
                <p>Total Paid: {formatNaira(confirmedOrder.total_amount)}</p>
                <p className="font-mono font-bold bg-white p-2 rounded border border-emerald-200">
                  Customer Delivery OTP: {confirmedOrder.delivery_otp}
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmedOrder(null)}
                  className="w-full py-2 rounded-lg bg-emerald-800 text-white font-bold"
                >
                  Place Another Order
                </button>
              </div>
            ) : cart.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">Your cart is currently empty.</p>
            ) : (
              <>
                <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {cart.map((item) => (
                    <div key={item.product.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{item.product.name}</p>
                        <p className="text-slate-500">
                          {item.qty} Ã— {formatNaira(item.product.retail_price)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, -1)}
                          className="p-1 rounded bg-slate-100"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-bold">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, 1)}
                          className="p-1 rounded bg-slate-100"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, -item.qty)}
                          className="p-1 text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {hasPom && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-extrabold text-amber-950 flex items-center gap-1">
                        <ShieldCheck className="w-4 h-4" /> Approved Prescription Code Required
                      </p>
                      <Link href="/prescription" className="underline font-bold text-amber-900">
                        Upload RX
                      </Link>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={rxCodeInput}
                        onChange={(e) => {
                          setRxCodeInput(e.target.value);
                          if (rxStatus !== 'IDLE') {
                            setRxStatus('IDLE');
                            setRxMessage('');
                            setVerifiedPrescriptionId(null);
                          }
                        }}
                        placeholder="Enter RX-XXXX"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-mono font-bold uppercase"
                      />
                      <button
                        type="button"
                        disabled={rxStatus === 'CHECKING'}
                        onClick={() => verifyPrescriptionCode(rxCodeInput)}
                        className="px-3 py-1.5 rounded-lg bg-amber-900 text-white font-bold disabled:opacity-50 shrink-0"
                      >
                        {rxStatus === 'CHECKING' ? 'Checking...' : 'Check RX'}
                      </button>
                    </div>
                    {rxMessage && (
                      <p
                        className={`font-semibold ${
                          rxStatus === 'APPROVED'
                            ? 'text-emerald-800'
                            : rxStatus === 'PENDING_REVIEW'
                              ? 'text-amber-900'
                              : 'text-rose-700'
                        }`}
                      >
                        {rxMessage}
                      </p>
                    )}
                    {verifiedPrescriptionId && rxStatus === 'APPROVED' && (
                      <p className="text-[11px] text-emerald-900 font-mono">
                        Verified RX Ref ID: {verifiedPrescriptionId}
                      </p>
                    )}
                  </div>
                )}

                <form onSubmit={handleCheckout} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDeliveryZone('ZARIA_RAPID');
                        setSelectedArea(ZARIA_AREAS[0]);
                      }}
                      className={`p-2 rounded-xl border text-left font-bold ${
                        deliveryZone === 'ZARIA_RAPID'
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200'
                      }`}
                    >
                      Zaria Rapid (₦1,000)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeliveryZone('NORTHERN_SAME_DAY');
                        setSelectedArea(NORTHERN_STATES[0]);
                      }}
                      className={`p-2 rounded-xl border text-left font-bold ${
                        deliveryZone === 'NORTHERN_SAME_DAY'
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200'
                      }`}
                    >
                      Northern States (₦3,500)
                    </button>
                  </div>

                  <select
                    value={selectedArea}
                    onChange={(e) => setSelectedArea(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    {(deliveryZone === 'ZARIA_RAPID' ? ZARIA_AREAS : NORTHERN_STATES).map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full Name *"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Phone Number *"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    required
                    value={streetAddress}
                    onChange={(e) => setStreetAddress(e.target.value)}
                    placeholder="Street / Hostel / Landmark *"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentGateway('PAYSTACK')}
                      className={`p-2 rounded-lg border font-bold flex items-center justify-center gap-1 ${
                        paymentGateway === 'PAYSTACK'
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5" /> Paystack
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentGateway('FLUTTERWAVE')}
                      className={`p-2 rounded-lg border font-bold flex items-center justify-center gap-1 ${
                        paymentGateway === 'FLUTTERWAVE'
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200'
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5" /> Flutterwave
                    </button>
                  </div>

                  <div className="border-t border-slate-100 pt-2 space-y-1">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span className="font-bold">{formatNaira(subtotal)}</span>
                    </div>
                    {coldChainFee > 0 && (
                      <div className="flex justify-between text-sky-800">
                        <span>Cold-Chain Pack</span>
                        <span className="font-bold">{formatNaira(coldChainFee)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Delivery</span>
                      <span className="font-bold">{formatNaira(deliveryFee)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-extrabold pt-1">
                      <span>Total Prepaid</span>
                      <span className="text-emerald-800">{formatNaira(grandTotal)}</span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || rxStatus === 'CHECKING'}
                    className="w-full py-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white font-extrabold"
                  >
                    {submitting ? 'Processing...' : `Pay ${formatNaira(grandTotal)} (Prepaid)`}
                  </button>
                </form>
              </>
            )}
          </aside>
        </div>
      </main>

      <footer className="bg-slate-900 text-slate-300 border-t border-slate-800 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 text-xs flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="font-bold text-white">
            Rukayyah Pharmaceutical Ltd. • 8 &amp; 9 Sokoto Rd., Beside Union Bank, Samaru, Zaria
          </p>
          <p className="text-slate-400">
            Supt. Pharmacist: Pharm. Shittu Muhammed Tajudeen (PCN Reg: 023537)
          </p>
        </div>
      </footer>
    </div>
  );
}


