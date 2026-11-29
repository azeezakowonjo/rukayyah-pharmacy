'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

interface RiderRecord {
  id: string;
  name: string;
  phone?: string | null;
  active?: boolean | null;
}

interface DispatchOrder {
  id: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  delivery_address?: string | null;
  delivery_zone?: string | null;
  dispatch_type?: string | null;
  payment_status?: string | null;
  order_status?: string | null;
  status?: string | null;
  rider_id?: string | null;
  delivery_otp?: string | number | null;
  total_amount?: number | null;
  created_at?: string | null;
}

export default function ZariaRiderDispatchPage() {
  const [orders, setOrders] = useState<DispatchOrder[]>([]);
  const [riders, setRiders] = useState<RiderRecord[]>([]);
  const [selectedRiderByOrder, setSelectedRiderByOrder] = useState<Record<string, string>>({});
  const [otpInputByOrder, setOtpInputByOrder] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadDispatchData = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: orderRows, error: orderErr }, { data: riderRows, error: riderErr }] =
        await Promise.all([
          supabase.from('orders').select('*').order('created_at', { ascending: false }),
          supabase.from('riders').select('*').order('name', { ascending: true }),
        ]);

      if (orderErr) {
        setBanner({ type: 'err', text: `Could not load orders: ${orderErr.message}` });
      } else if (orderRows) {
        const zariaRapidOnly = (orderRows as DispatchOrder[]).filter((row) => {
          const zone = String(row.delivery_zone || '').toUpperCase();
          const dtype = String(row.dispatch_type || '').toUpperCase();
          return (
            zone.includes('ZARIA_RAPID') ||
            zone.includes('ZARIA LOCAL') ||
            dtype.includes('ZARIA_RAPID')
          );
        });
        setOrders(zariaRapidOnly);

        setSelectedRiderByOrder((prev) => {
          const next = { ...prev };
          for (const row of zariaRapidOnly) {
            if (!next[row.id] && row.rider_id) {
              next[row.id] = row.rider_id;
            }
          }
          return next;
        });
      }

      if (!riderErr && riderRows) {
        setRiders(riderRows as RiderRecord[]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDispatchData();
  }, [loadDispatchData]);

  const getOrderState = (order: DispatchOrder) =>
    String(order.order_status || order.status || 'PENDING').toUpperCase();

  const handleAssignAndDispatch = async (order: DispatchOrder) => {
    setBanner(null);
    const chosenRiderId = selectedRiderByOrder[order.id] || order.rider_id || null;
    setBusyOrderId(order.id);

    try {
      const updatePayload: Record<string, unknown> = {
        order_status: 'OUT_FOR_DELIVERY',
        status: 'OUT_FOR_DELIVERY',
      };
      if (chosenRiderId) {
        updatePayload.rider_id = chosenRiderId;
      }

      const { error } = await supabase
        .from('orders')
        .update(updatePayload)
        .eq('id', order.id);

      if (error) {
        setBanner({ type: 'err', text: `Failed to mark OUT_FOR_DELIVERY: ${error.message}` });
      } else {
        setBanner({
          type: 'ok',
          text: `Order #${order.id.slice(0, 8)} assigned and marked OUT_FOR_DELIVERY.`,
        });
        await loadDispatchData();
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleVerifyOtpAndDeliver = async (order: DispatchOrder) => {
    setBanner(null);
    const enteredOtp = (otpInputByOrder[order.id] || '').trim();
    const expectedOtp = String(order.delivery_otp ?? '').trim();

    if (!/^\d{4}$/.test(enteredOtp)) {
      setBanner({
        type: 'err',
        text: 'Enter the customer’s 4-digit delivery OTP before marking DELIVERED.',
      });
      return;
    }

    if (!expectedOtp || enteredOtp !== expectedOtp) {
      setBanner({
        type: 'err',
        text: 'Invalid 4-digit OTP. Confirm the code with the customer before completing delivery.',
      });
      return;
    }

    setBusyOrderId(order.id);
    try {
      const { error } = await supabase
        .from('orders')
        .update({
          order_status: 'DELIVERED',
          status: 'DELIVERED',
        })
        .eq('id', order.id);

      if (error) {
        setBanner({ type: 'err', text: `Could not mark DELIVERED: ${error.message}` });
      } else {
        setBanner({
          type: 'ok',
          text: `OTP verified — Order #${order.id.slice(0, 8)} marked DELIVERED.`,
        });
        setOtpInputByOrder((prev) => ({ ...prev, [order.id]: '' }));
        await loadDispatchData();
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-emerald-900 text-white shadow">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
          <div>
            <h1 className="text-xl font-bold">
              Rukayyah Pharmacy — Zaria Rapid Dispatch Rider View
            </h1>
            <p className="text-xs text-emerald-200">
              8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria • ZARIA_RAPID &amp; 4-Digit OTP Verification
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <button
              type="button"
              onClick={loadDispatchData}
              className="rounded-lg bg-emerald-800 px-3 py-1.5 text-white hover:bg-emerald-700"
            >
              Refresh Orders
            </button>
            <a
              href="/admin"
              className="rounded-lg border border-emerald-300 px-3 py-1.5 text-white hover:bg-emerald-800"
            >
              Admin Portal
            </a>
          </div>
        </div>
      </header>

      {banner && (
        <div
          className={`border-b px-4 py-3 text-center text-xs font-semibold ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-rose-200 bg-rose-50 text-rose-950'
          }`}
        >
          {banner.text}
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Zaria Rapid Delivery Queue</h2>
            <p className="text-xs text-slate-500">
              Assign a rider, set status to OUT_FOR_DELIVERY, and verify the customer’s 4-digit OTP to complete delivery
            </p>
          </div>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
            Zaria Orders: {orders.length}
          </span>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading Zaria rapid delivery orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No Zaria rapid dispatch orders found right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {orders.map((order) => {
              const currentState = getOrderState(order);
              const isDelivered = currentState === 'DELIVERED';
              const isBusy = busyOrderId === order.id;
              const chosenRider = selectedRiderByOrder[order.id] ?? order.rider_id ?? '';
              const otpValue = otpInputByOrder[order.id] ?? '';

              return (
                <article
                  key={order.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs text-slate-400">#{order.id.slice(0, 8)}</p>
                      <h3 className="text-base font-bold text-slate-900">
                        {order.customer_name || 'Customer'}
                      </h3>
                      <p className="text-xs text-slate-600">
                        {order.customer_phone || 'No phone provided'}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        isDelivered
                          ? 'bg-emerald-100 text-emerald-900'
                          : currentState === 'OUT_FOR_DELIVERY'
                          ? 'bg-sky-100 text-sky-900'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {currentState}
                    </span>
                  </div>

                  <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <strong className="text-slate-900">Drop-off:</strong>{' '}
                    {order.delivery_address || 'Samaru / Zaria address not specified'}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span>
                      Payment: <strong>{order.payment_status || 'PENDING'}</strong>
                    </span>
                    <span>
                      Total:{' '}
                      <strong className="text-slate-900">
                        ₦{Number(order.total_amount || 0).toLocaleString()}
                      </strong>
                    </span>
                  </div>

                  {!isDelivered && (
                    <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                      <div className="flex flex-wrap gap-2">
                        <select
                          aria-label="Assign rider"
                          value={chosenRider}
                          onChange={(e) =>
                            setSelectedRiderByOrder((prev) => ({
                              ...prev,
                              [order.id]: e.target.value,
                            }))
                          }
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          <option value="">Select Rider...</option>
                          {riders.map((rider) => (
                            <option key={rider.id} value={rider.id}>
                              {rider.name} {rider.phone ? `(${rider.phone})` : ''}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAssignAndDispatch(order)}
                          className="rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800 disabled:bg-slate-300"
                        >
                          Mark OUT_FOR_DELIVERY
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          placeholder="4-digit OTP"
                          value={otpValue}
                          onChange={(e) =>
                            setOtpInputByOrder((prev) => ({
                              ...prev,
                              [order.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                            }))
                          }
                          className="w-32 rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm tracking-widest"
                        />

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleVerifyOtpAndDeliver(order)}
                          className="flex-1 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:bg-slate-300"
                        >
                          Verify OTP &amp; Mark DELIVERED
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}