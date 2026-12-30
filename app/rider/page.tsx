'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Bike,
  Store,
  Navigation,
  CheckCircle2,
  Snowflake,
  ArrowLeft,
  RefreshCw,
  ShieldCheck,
  X
} from 'lucide-react';

// Read Supabase REST credentials from environment when running inside Next.js
const supabaseUrl =
  typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_SUPABASE_URL
    ? process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '')
    : '';
const supabaseAnonKey =
  typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    : '';

interface RiderOrder {
  id: string;
  order_ref: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  cold_chain_required: boolean;
  tamper_seal_code: string | null;
  total_amount: number;
  fulfilment_status: string;
  delivery_otp: string | null;
  created_at: string;
}

const formatNaira = (amount: number) =>
  '\u20A6' + Number(amount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 });

const getLagosDayKey = (value?: string | null) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

const getRiderPayoutForOrder = (order: Record<string, unknown>) => {
  const fee = Number(order.delivery_fee);
  const baseFee = Number.isFinite(fee) && fee > 0 ? fee : 1000;
  return Math.round(baseFee * 0.7);
};

export default function ZariaRiderPage() {
  const [orders, setOrders] = useState<RiderOrder[]>([]);
  const [walletTotal, setWalletTotal] = useState<number>(0);
  const [queueTab, setQueueTab] = useState<'ACTIVE' | 'DELIVERED'>('ACTIVE');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{ title: string; message: string; isError?: boolean } | null>(
    null
  );

  const showToast = (title: string, message: string, isError = false) => {
    setToast({ title, message, isError });
    setTimeout(() => setToast(null), 5000);
  };

  const fetchZariaDispatches = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/orders', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        const rows = Array.isArray(data.orders) ? data.orders : [];
        const allowed = new Set(['DISPENSED', 'SEALED_READY', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED']);
        setOrders(
          rows.filter(
            (o: any) =>
              o.delivery_zone === 'ZARIA_RAPID' && allowed.has(o.fulfilment_status)
          )
        );
        try {
          const wRes = await fetch('/api/rider/wallet', { credentials: 'include' });
          if (wRes.ok) {
            const wData = await wRes.json();
            const entries = Array.isArray(wData) ? wData : (wData.entries || wData.data || []);
            if (entries.length > 0) {
              const sum = entries.reduce((acc: number, e: any) => acc + Number(e.amount || 0), 0);
              setWalletTotal(sum);
            }
          }
        } catch {
          // Keep fallback payout if wallet endpoint is unavailable
        }
        setLoading(false);
        return;
      }
    } catch {
      // Fallback if offline
    }

    // Preview / offline fallback sample job
    setOrders([
      {
        id: 'demo-1',
        order_ref: 'RUK-8941',
        customer_name: 'Amina Abdullahi',
        customer_phone: '0803 451 9920',
        delivery_address: 'GRA Zaria — Near Aviation College Gate',
        cold_chain_required: true,
        tamper_seal_code: 'SEAL-8492',
        total_amount: 15500,
        fulfilment_status: 'READY_FOR_PICKUP',
        delivery_otp: null,
        created_at: new Date().toISOString()
      }
    ]);
    setLoading(false);
  };

  useEffect(() => {
    fetchZariaDispatches();
  }, []);

  const activeJobsCount = useMemo(
    () => orders.filter((o) => o.fulfilment_status !== 'DELIVERED').length,
    [orders]
  );

  const handleStartDelivery = async (order: RiderOrder) => {
    if (order.id !== 'demo-1') {
      const res = await fetch('/api/orders/' + encodeURIComponent(order.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fulfilment_status: 'OUT_FOR_DELIVERY' })
      });
      if (!res.ok) {
        showToast('Update Error', 'Could not update delivery status.', true);
        return;
      }
    }

    setOrders((prev) =>
      prev.map((o) => (o.id === order.id ? { ...o, fulfilment_status: 'OUT_FOR_DELIVERY' } : o))
    );
    showToast('Transit Started', 'Order ' + order.order_ref + ' picked up from Samaru hub.');
  };

  const handleConfirmOtpDelivery = async (order: RiderOrder) => {
    const entered = (otpInputs[order.id] || '').trim();
    const expected = (order.delivery_otp || '').trim();

    if (!entered || entered !== expected) {
      showToast(
        'Invalid 4-Digit OTP',
        'Ask the customer for their 4-digit delivery OTP before handing over medication.',
        true
      );
      return;
    }

    if (order.id !== 'demo-1') {
      const res = await fetch('/api/orders/' + encodeURIComponent(order.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fulfilment_status: 'DELIVERED', delivery_otp: entered })
      });
      if (!res.ok) {
        showToast('Update Error', 'Could not confirm delivery.', true);
        return;
      }
    }

    setOrders((prev) =>
      prev.map((o) => (o.id === order.id ? { ...o, fulfilment_status: 'DELIVERED' } : o))
    );
    showToast(
      'Delivered & OTP Verified!',
      'Order ' + order.order_ref + ' completed. \u20A6700 rider fee credited.'
    );
  };

  const activeDispatchCount = orders.filter((o) => o.fulfilment_status !== 'DELIVERED').length;
  const deliveredDispatchCount = orders.filter((o) => o.fulfilment_status === 'DELIVERED').length;
    const [todayKey, setTodayKey] = useState('');
  useEffect(() => { setTodayKey(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())); }, []);
const dailyRiderTotals = useMemo(() => {
    // Computed client-side via useEffect below
    const activeTodayKey = todayKey;
    const list = Array.isArray(orders) ? orders : [];
    let deliveredToday = 0;
    let estFeesToday = 0;
    let remainingStops = 0;

    for (const rawOrder of list) {
      const o = rawOrder as unknown as Record<string, unknown>;
      const status = String(o.fulfilment_status ?? '').toUpperCase();
      const stamp = String(o.delivered_at ?? o.updated_at ?? o.created_at ?? '');
      if (status === 'DELIVERED') {
        if (!stamp || activeTodayKey && getLagosDayKey(stamp) === activeTodayKey) {
          deliveredToday += 1;
          estFeesToday += getRiderPayoutForOrder(o);
        }
      } else if (!['CANCELLED', 'QUARANTINED'].includes(status)) {
        remainingStops += 1;
      }
    }

    return { deliveredToday, estFeesToday, remainingStops };
  }, [orders, todayKey]);
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      const isDelivered = o.fulfilment_status === 'DELIVERED';
      if (queueTab === 'ACTIVE' && isDelivered) return false;
      if (queueTab === 'DELIVERED' && !isDelivered) return false;
      if (!q) return true;
      const hay = [o.order_ref, o.customer_name, o.delivery_address, o.customer_phone]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orders, queueTab, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={
              'rounded-xl shadow-2xl border p-4 flex items-start gap-3 text-white ' +
              (toast.isError ? 'bg-rose-950 border-rose-700' : 'bg-emerald-950 border-emerald-700')
            }
          >
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-300" />
            <div className="flex-1 text-xs">
              <p className="font-bold text-sm">{toast.title}</p>
              <p className="text-slate-200 mt-0.5">{toast.message}</p>
            </div>
            <button type="button" onClick={() => setToast(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* TOP NAVIGATION BAR */}
      <div className="bg-slate-900 text-white text-xs py-2.5 px-4 border-b border-slate-800">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-emerald-300">
            <Bike className="w-4 h-4" />
            <span>Rukayyah Pharmacy • Zaria Rapid Dispatch Rider Portal</span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/admin"
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
            >
              Pharmacist Admin
            </a>
            <a
              href="/"
              className="px-3 py-1 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Storefront
            </a>
          </div>
        </div>
      </div>

      <main className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-6 flex-1 space-y-5">
        {/* RIDER HEADER CARD */}
        <div className="bg-emerald-950 text-white rounded-2xl p-5 shadow-md flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
              Active Zaria Dispatch Rider
            </p>
            <h1 className="text-lg font-extrabold mt-0.5">
              Musa Ibrahim • Bike: ZRA-RUK-04
            </h1>
            <p className="text-xs text-emerald-200 mt-0.5">
              Pickup Hub: 8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-emerald-900/90 border border-emerald-700 px-4 py-2 rounded-xl text-right">
              <span className="text-[10px] uppercase text-emerald-300 block font-bold">
                Active Jobs
              </span>
              <span className="text-xl font-extrabold">{activeJobsCount}</span>
            </div>
            <button
              type="button"
              onClick={fetchZariaDispatches}
              className="p-3 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white"
              title="Refresh dispatch queue"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* PCN CHAIN-OF-CUSTODY NOTICE */}
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <p>
            <strong>PCN GDP Chain-of-Custody:</strong> Only Zaria Rapid orders signed off and tamper-sealed by the Superintendent Pharmacist in <strong>/admin</strong> appear here. All orders are <strong>100% Prepaid</strong>—do not collect cash from customers.
          </p>
        </div>
          {/* Portal-safe Daily Running Totals (No Pay on Delivery) */}
          <div className="grid grid-cols-3 gap-2 mb-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Delivered Today</p>
              <p className="text-lg font-extrabold text-slate-900">{dailyRiderTotals.deliveredToday}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Est. Fees Today</p>
              <p className="text-lg font-extrabold text-emerald-800">{formatNaira(dailyRiderTotals.estFeesToday)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Remaining Stops</p>
              <p className="text-lg font-extrabold text-slate-900">{dailyRiderTotals.remainingStops}</p>
            </div>
          </div>

        {/* DISPATCH QUEUE */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Loading Zaria dispatch queue...
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-800">No released Zaria deliveries yet</p>
            <p className="text-xs text-slate-500">
              Place a Zaria Rapid order on the Storefront and release it in Pharmacist Admin to see it appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between shadow-sm mb-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setQueueTab('ACTIVE')}
              className={queueTab === 'ACTIVE' ? 'px-4 py-2 rounded-xl text-xs font-extrabold transition bg-emerald-900 text-white' : 'px-4 py-2 rounded-xl text-xs font-extrabold transition bg-slate-100 text-slate-700 hover:bg-slate-200'}
            >
              Needs Pickup / Active ({activeDispatchCount})
            </button>
            <button
              type="button"
              onClick={() => setQueueTab('DELIVERED')}
              className={queueTab === 'DELIVERED' ? 'px-4 py-2 rounded-xl text-xs font-extrabold transition bg-slate-900 text-white' : 'px-4 py-2 rounded-xl text-xs font-extrabold transition bg-slate-100 text-slate-700 hover:bg-slate-200'}
            >
              Delivered ({deliveredDispatchCount})
            </button>
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order ref, customer, street..."
            className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        {filteredOrders.map((job) => (
              <div
                key={job.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-extrabold text-slate-900">
                        {job.order_ref}
                      </span>
                      {job.tamper_seal_code && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-extrabold bg-slate-900 text-emerald-300">
                          {job.tamper_seal_code}
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900">
                        PREPAID — DO NOT COLLECT CASH
                      </span>
                      {job.cold_chain_required && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-900 inline-flex items-center gap-1">
                          <Snowflake className="w-3 h-3" /> Cold-Chain Gel Box (28)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Patient: <strong>{job.customer_name}</strong> • {job.customer_phone}
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="text-[11px] text-slate-400 block">Rider Payout</span>
                    <span className="text-base font-extrabold text-emerald-800">{formatNaira(Math.round((Number((job as { delivery_fee?: number }).delivery_fee) || 1000) * 0.7))}</span>
                  </div>
                </div>

                <div className="space-y-2 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                  <div className="flex items-start gap-2">
                    <Store className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-slate-700">PICKUP:</span>{' '}
                      <span className="text-slate-600">
                        8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Navigation className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-slate-700">DROP-OFF:</span>{' '}
                      <span className="text-slate-900 font-bold">{job.delivery_address}</span>
                    </div>
                  </div>
                </div>

                {(job.fulfilment_status === 'DISPENSED' || job.fulfilment_status === 'SEALED_READY' || job.fulfilment_status === 'READY_FOR_PICKUP') && (
                  <button
                    type="button"
                    onClick={() => handleStartDelivery(job)}
                    className="w-full py-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold"
                  >
                    Confirm Samaru Pickup & Start Zaria Transit
                  </button>
                )}

                {job.fulfilment_status === 'OUT_FOR_DELIVERY' && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-emerald-950">
                        Enter Customer&apos;s 4-Digit Delivery OTP
                      </span>
                      {job.delivery_otp && (
                        <span className="text-[11px] font-mono font-bold bg-white px-2.5 py-0.5 rounded border border-emerald-200 text-emerald-800">
                          OTP Hint: {job.delivery_otp}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={4}
                        value={otpInputs[job.id] || ''}
                        onChange={(e) =>
                          setOtpInputs((prev) => ({ ...prev, [job.id]: e.target.value }))
                        }
                        placeholder="0000"
                        className="flex-1 px-3 py-2 rounded-xl border border-emerald-300 text-sm font-mono font-extrabold tracking-widest text-center bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleConfirmOtpDelivery(job)}
                        className="px-5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold"
                      >
                        Delivered & Verified
                      </button>
                    </div>
                  </div>
                )}

                {job.fulfilment_status === 'DELIVERED' && (
                  <div className="p-3 rounded-xl bg-emerald-100 text-emerald-950 text-xs font-extrabold flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span>Delivered & Verified via Customer OTP ({job.delivery_otp})</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}



