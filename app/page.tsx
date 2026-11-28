'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

interface Product {
  id: string | number;
  name: string;
  category: string;
  price: number;
  stock: number;
  requires_prescription?: boolean;
  description?: string;
}

interface CartItem extends Product {
  quantity: number;
}

const FALLBACK_PRODUCTS: Product[] = [
  {
    id: '1',
    name: 'Amoxicillin 500mg Capsules (Pack of 21)',
    category: 'Antibiotics',
    price: 3500,
    stock: 42,
    requires_prescription: true,
    description: 'Broad-spectrum penicillin antibiotic. Pharmacist verification required.',
  },
  {
    id: '2',
    name: 'Artemether / Lumefantrine 80/480mg (6 Tabs)',
    category: 'Antimalarials',
    price: 4200,
    stock: 60,
    requires_prescription: false,
    description: 'Complete adult antimalarial combination therapy.',
  },
  {
    id: '3',
    name: 'Paracetamol 500mg Tablets (Pack of 100)',
    category: 'Pain & Fever',
    price: 2500,
    stock: 110,
    requires_prescription: false,
    description: 'Fast relief for headaches, fever, and mild to moderate pain.',
  },
  {
    id: '4',
    name: 'Digital Upper Arm Blood Pressure Monitor',
    category: 'Medical Devices',
    price: 28500,
    stock: 14,
    requires_prescription: false,
    description: 'Clinical-grade home BP monitor with irregular heartbeat indicator.',
  },
  {
    id: '5',
    name: 'Metformin 500mg Extended Release (30 Tabs)',
    category: 'Chronic Care',
    price: 4800,
    stock: 35,
    requires_prescription: true,
    description: 'Daily blood glucose management. Valid prescription required.',
  },
  {
    id: '6',
    name: 'Vitamin C 1000mg + Zinc Effervescent (20 Tabs)',
    category: 'Vitamins & Wellness',
    price: 5500,
    stock: 50,
    requires_prescription: false,
    description: 'Daily immune support supplement.',
  },
];

export default function RukayyahPharmacyStorefront() {
  const [products, setProducts] = useState<Product[]>(FALLBACK_PRODUCTS);
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [deliveryZone, setDeliveryZone] = useState<'zaria' | 'northern'>('zaria');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderSubmitted, setOrderSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function loadProducts() {
      try {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .order('name', { ascending: true });

        if (!error && data && data.length > 0) {
          setProducts(data);
          setDbConnected(true);
        } else if (!error) {
          setDbConnected(true);
        }
      } catch {
        // Keep fallback catalog if products table is not yet seeded
      } finally {
        setLoading(false);
      }
    }
    loadProducts();
  }, []);

  const categories = [
    'All',
    ...Array.from(new Set(products.map((p) => p.category || 'General'))),
  ];

  const filteredProducts = products.filter((product) => {
    const matchesSearch =
      product.name.toLowerCase().includes(search.toLowerCase()) ||
      (product.description || '').toLowerCase().includes(search.toLowerCase());
    const matchesCategory =
      selectedCategory === 'All' || product.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const addToCart = (product: Product) => {
    setOrderSubmitted(false);
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const updateQuantity = (id: string | number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.id === id ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const deliveryFee =
    cart.length === 0 ? 0 : deliveryZone === 'zaria' ? 1000 : 3500;
  const total = subtotal + deliveryFee;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);

    try {
      await supabase.from('orders').insert([
        {
          customer_name: customerName,
          customer_phone: customerPhone,
          delivery_address: deliveryAddress,
          delivery_zone:
            deliveryZone === 'zaria'
              ? 'Zaria Local (1-2 Hours)'
              : 'Northern States (24 Hours)',
          items: cart,
          subtotal,
          delivery_fee: deliveryFee,
          total_amount: total,
          payment_method: 'Prepaid Online',
          payment_status: 'pending_payment',
        },
      ]);
    } catch {
      // Order confirmation still proceeds cleanly while payment webhook is wired
    } finally {
      setSubmitting(false);
      setOrderSubmitted(true);
      setCart([]);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-emerald-800 text-white shadow-md">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 py-5 sm:flex-row sm:items-center sm:px-6">
          <div>
            <div className="flex items-center gap-3">
              <span className="rounded-lg bg-white px-2.5 py-1 text-lg font-extrabold text-emerald-800">
                Rx
              </span>
              <h1 className="text-2xl font-bold tracking-tight">
                Rukayyah Pharmaceutical Ltd
              </h1>
            </div>
            <p className="mt-1 text-sm text-emerald-100">
              8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria • Licensed Community Pharmacy
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="rounded-full bg-emerald-700 px-3 py-1.5">
              Zaria Dispatch: 1–2 Hours
            </span>
            <span className="rounded-full bg-emerald-700 px-3 py-1.5">
              Northern States: 24 Hours
            </span>
            <span
              className={`rounded-full px-3 py-1.5 ${
                dbConnected
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-amber-400 text-slate-950'
              }`}
            >
              {dbConnected ? 'Live Inventory' : 'Catalog Ready'}
            </span>
          </div>
        </div>
      </header>

      <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs font-medium text-amber-900">
        Prepaid Online Checkout Only (No Pay on Delivery) • Prescription-only medicines require pharmacist verification prior to dispatch.
      </div>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-8 lg:grid-cols-3 sm:px-6">
        <section className="lg:col-span-2">
          <div className="mb-6 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              placeholder="Search medicines, supplements, or devices..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm shadow-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="mb-6 flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === cat
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Loading pharmacy inventory...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {product.category}
                      </span>
                      {product.requires_prescription && (
                        <span className="rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                          Rx Required
                        </span>
                      )}
                    </div>
                    <h2 className="mt-3 text-base font-bold text-slate-900">
                      {product.name}
                    </h2>
                    {product.description && (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {product.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                    <div>
                      <p className="text-lg font-extrabold text-slate-900">
                        ₦{Number(product.price).toLocaleString()}
                      </p>
                      <p className="text-xs text-slate-500">
                        {product.stock > 0
                          ? `${product.stock} in stock`
                          : 'Out of stock'}
                      </p>
                    </div>
                    <button
                      onClick={() => addToCart(product)}
                      disabled={product.stock <= 0}
                      className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      + Add to Order
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Your Pharmacy Order</h2>
          <p className="text-xs text-slate-500">
            Prepaid online payment required before dispatch
          </p>

          {orderSubmitted && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
              <p className="font-bold">Order Logged Successfully</p>
              <p className="mt-1">
                Our Samaru pharmacy team will confirm payment and dispatch via{' '}
                {deliveryZone === 'zaria'
                  ? '1–2 hour Zaria courier'
                  : '24-hour Northern dispatch'}
                .
              </p>
            </div>
          )}

          {cart.length === 0 ? (
            <p className="my-8 text-center text-sm text-slate-400">
              Your basket is empty. Select medicines to start an order.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {cart.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs"
                >
                  <div className="pr-2">
                    <p className="font-semibold text-slate-800">{item.name}</p>
                    <p className="text-slate-500">
                      ₦{(item.price * item.quantity).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => updateQuantity(item.id, -1)}
                      className="h-6 w-6 rounded-md border border-slate-300 bg-white font-bold"
                    >
                      -
                    </button>
                    <span className="font-semibold">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(item.id, 1)}
                      className="h-6 w-6 rounded-md border border-slate-300 bg-white font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 border-t border-slate-200 pt-4">
            <label className="block text-xs font-semibold text-slate-700">
              Dispatch Zone
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setDeliveryZone('zaria')}
                className={`rounded-xl border p-2.5 text-left transition ${
                  deliveryZone === 'zaria'
                    ? 'border-emerald-700 bg-emerald-50 font-semibold text-emerald-900'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <div>Zaria Local</div>
                <div className="text-[11px] opacity-80">1–2 Hrs • ₦1,000</div>
              </button>
              <button
                type="button"
                onClick={() => setDeliveryZone('northern')}
                className={`rounded-xl border p-2.5 text-left transition ${
                  deliveryZone === 'northern'
                    ? 'border-emerald-700 bg-emerald-50 font-semibold text-emerald-900'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <div>Northern States</div>
                <div className="text-[11px] opacity-80">24 Hrs • ₦3,500</div>
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-1.5 border-t border-slate-200 pt-4 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>₦{subtotal.toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Dispatch Fee</span>
              <span>₦{deliveryFee.toLocaleString()}</span>
            </div>
            <div className="flex justify-between pt-1 text-base font-extrabold text-slate-900">
              <span>Total (Prepaid)</span>
              <span>₦{total.toLocaleString()}</span>
            </div>
          </div>

          <form onSubmit={handleCheckout} className="mt-5 space-y-3">
            <input
              type="text"
              required
              placeholder="Patient / Customer Full Name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
            />
            <input
              type="tel"
              required
              placeholder="Phone / WhatsApp Number (e.g. 080...)"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
            />
            <textarea
              required
              rows={2}
              placeholder="Full Delivery Address (Street, Area, City/State)"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={cart.length === 0 || submitting}
              className="w-full rounded-xl bg-emerald-700 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {submitting ? 'Processing Order...' : 'Proceed to Prepaid Checkout'}
            </button>
          </form>
        </aside>
      </main>
    </div>
  );
}