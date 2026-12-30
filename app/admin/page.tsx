'use client';
import { CreateAdminModal } from '@/components/CreateAdminModal';
import { applyMarkup, resolveRetailPrice } from '@/lib/pricing';

const SHOW_PHARMACIST_FINANCIALS = false;


const SHOW_PHARMACIST_PRICING = false;
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import SamaruCounterPos, { type PosCatalogItem } from "@/components/pos/SamaruCounterPos";
import {
  BadgeCheck,
  RefreshCw,
  Download,
  FileText,
  CheckCircle2,
  XCircle,
  ExternalLink,
  PackageCheck,
  Boxes,
  Store,
  AlertTriangle,
  Share2,
} from 'lucide-react';
import { buildPrescriptionWhatsAppUrl } from '@/lib/prescriptionShare';
import AdminUserProvisioner from '@/components/AdminUserProvisioner';

const supabaseUrl =
  typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_SUPABASE_URL
    ? process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '')
    : '';
const supabaseAnonKey =
  typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    : '';

type AdminTab = 'packing' | 'inventory' | 'pos' | 'prescriptions';

interface PrescriptionRow {
  id?: string;
  rx_code: string;
  patient_name: string;
  patient_phone?: string | null;
  prescriber_name: string;
  prescriber_reg_no?: string | null;
  hospital_address?: string | null;
  file_url?: string | null;
  notes?: string | null;
  status: string;
  dispensed_order_ref?: string | null;
  expires_at?: string | null;
  created_at?: string | null;
}

interface OrderRow {
  id?: string;
  order_ref: string;
  customer_name?: string | null;
  payment_status?: string | null;
  fulfilment_status?: string | null;
  channel?: string | null;
  total_amount?: number | null;
  created_at?: string | null;
}

interface InventoryRow {
  id?: string;
  sku: string;
  name: string;
  unit_cost?: number | null;
  selling_price?: number | null;
  retail_price?: number | null;
  unit_price?: number | null;
  cost_price?: number | null;
  cold_chain_fee?: number | null;
  stock_qty?: number | null;
  expiry_date?: string | null;
}

const FALLBACK_PRESCRIPTIONS: PrescriptionRow[] = [
  {
    rx_code: 'RX-6965',
    patient_name: 'Azeez Olatunji Akowonjo',
    patient_phone: '07365402967',
    prescriber_name: 'Kambai Adamu',
    prescriber_reg_no: '6756',
    hospital_address: 'ABUTH',
    file_url: null,
    status: 'PENDING_REVIEW',
    expires_at: '2027-06-18',
  },
  {
    rx_code: 'RX-4666',
    patient_name: 'Azeez Olatunji Akowonjo',
    patient_phone: '07365402967',
    prescriber_name: 'Hajara Imam',
    prescriber_reg_no: '67564',
    hospital_address: 'ABUTH',
    file_url: null,
    status: 'PENDING_REVIEW',
    expires_at: '2027-06-18',
  },
];

const FALLBACK_ORDERS: OrderRow[] = [
  { order_ref: 'RUK-8953', payment_status: 'PAID', fulfilment_status: 'OUT_FOR_DELIVERY', channel: 'WEB', total_amount: 2560 },
  { order_ref: 'RUK-2721', payment_status: 'PAID', fulfilment_status: 'OUT_FOR_DELIVERY', channel: 'WEB', total_amount: 2560 },
  { order_ref: 'RUK-5340', payment_status: 'PAID', fulfilment_status: 'OUT_FOR_DELIVERY', channel: 'WEB', total_amount: 2560 },
  { order_ref: 'RUK-1949', payment_status: 'PAID', fulfilment_status: 'OUT_FOR_DELIVERY', channel: 'WEB', total_amount: 2560 },
];

export default function PharmacistAdminPage() {
  const [sessionRole, setSessionRole] = useState<string>('PHARMACIST');
  const [activeTab, setActiveTab] = useState<AdminTab>('prescriptions');
  const isManager = sessionRole === 'MANAGER';
  const canViewPrescriptions = sessionRole === 'MANAGER' || sessionRole === 'PHARMACIST';
  const canUsePacking = sessionRole === 'MANAGER' || sessionRole === 'SALES' || sessionRole === 'STAFF';
  const canUsePos = sessionRole === 'MANAGER' || sessionRole === 'SALES' || sessionRole === 'STAFF';
  const [prescriptions, setPrescriptions] = useState<PrescriptionRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [orderTab, setOrderTab] = useState<'ALL' | 'PACKING' | 'SEALED' | 'DELIVERED'>('PACKING');
  const [orderSearch, setOrderSearch] = useState('');
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [updatingRxCode, setUpdatingRxCode] = useState<string | null>(null);
  const [rxStatusFilter, setRxStatusFilter] = useState<'PENDING_REVIEW' | 'APPROVED' | 'DISPENSED' | 'REJECTED' | 'ALL'>('PENDING_REVIEW');
  const [rxSearch, setRxSearch] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Samaru Counter POS quick state
  const [posSku, setPosSku] = useState('RUK-PCM-500');
  const [posQty, setPosQty] = useState(1);
  const [posAmount, setPosAmount] = useState(1200);
  const [posPharmacistRef, setPosPharmacistRef] = useState('On-site Rx check');

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.authenticated || !data?.role) return;
        const role = String(data.role).toUpperCase();
        setSessionRole(role);
        if (role === 'SALES' || role === 'STAFF') setActiveTab('packing');
        else setActiveTab('prescriptions');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      const st = String(o.fulfilment_status || '').toUpperCase();
      if (orderTab === 'PACKING' && (st === 'SEALED_READY' || st === 'READY_FOR_PICKUP' || st === 'OUT_FOR_DELIVERY' || st === 'DELIVERED')) return false;
      if (orderTab === 'SEALED' && st !== 'SEALED_READY' && st !== 'READY_FOR_PICKUP' && st !== 'OUT_FOR_DELIVERY') return false;
      if (orderTab === 'DELIVERED' && st !== 'DELIVERED') return false;
      if (!q) return true;
      const hay = [o.order_ref, o.customer_name, o.channel, st]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    }).sort((a, b) => {
      const rank = (o: (typeof orders)[number]) => {
        const ch = String(o.channel || '').toUpperCase();
        const ref = String(o.order_ref || '').toUpperCase();
        const isWalkIn = ch === 'POS_STORE' || ch === 'WALK_IN' || ref.startsWith('POS-');
        const pay = String(o.payment_status || '').toUpperCase();
        const st = String(o.fulfilment_status || 'PENDING_PACKING').toUpperCase();
        if (!isWalkIn && pay === 'PAID' && st === 'PENDING_PACKING') return 0;
        if (!isWalkIn && pay === 'PAID') return 1;
        if (pay === 'PENDING_PAYMENT') return 2;
        if (pay === 'QUARANTINED') return 3;
        return 4;
      };
      return rank(a) - rank(b);
    });
  }, [orders, orderTab, orderSearch]);
  const loadPrescriptions = useCallback(async () => {
    const res = await fetch('/api/prescriptions', {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to load prescriptions (${res.status}): ${text}`);
    }
    const payload = (await res.json()) as
      | PrescriptionRow[]
      | { rows?: PrescriptionRow[]; prescriptions?: PrescriptionRow[] };
    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray(payload.rows)
        ? payload.rows
        : Array.isArray(payload.prescriptions)
          ? payload.prescriptions
          : [];
    setPrescriptions(rows);
  }, []);

    const updateFulfilmentStatus = async (orderId: string | number, nextStatus: string, deliveryOtp?: string) => {
    setStatusMessage(null);
    const res = await fetch('/api/orders/' + encodeURIComponent(String(orderId)), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fulfilment_status: nextStatus,
        ...(deliveryOtp ? { delivery_otp: deliveryOtp } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatusMessage(data.error || `Could not update status to ${nextStatus}.`);
      return;
    }
    setStatusMessage(`Order updated to ${nextStatus}.`);
    await loadOrders();
  };
  const loadOrders = useCallback(async () => {
    if (!supabaseUrl || !supabaseAnonKey) {
      setOrders(FALLBACK_ORDERS);
      return;
    }

    const res = await fetch('/api/orders', { cache: 'no-store' });

    if (!res.ok) {
      setOrders(FALLBACK_ORDERS);
      return;
    }

    const data = await res.json();
    const rows = (Array.isArray(data.orders) ? data.orders : []) as OrderRow[];
    setOrders(rows);
  }, []);

  const loadInventory = useCallback(async () => {
    if (!supabaseUrl || !supabaseAnonKey) return;

    const res = await fetch(`${supabaseUrl}/rest/v1/inventory?select=*`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
      cache: 'no-store',
    });

    if (res.ok) {
      const rows = (await res.json()) as InventoryRow[];
      setInventory(Array.isArray(rows) ? rows : []);
    }
  }, []);

  const refreshingRef = useRef(false);
  const refreshAll = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    try {
    setLoading(true);
    setErrorMessage(null);
    try {
      await Promise.all([loadPrescriptions(), loadOrders(), loadInventory()]);
      setNowMs(Date.now());
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Refresh failed.');
    } finally {
      setLoading(false);
    }
    } finally {
      refreshingRef.current = false;
    }
  }, [loadInventory, loadOrders, loadPrescriptions]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleSealOrder = async (orderId: string | number | undefined, orderRef?: string | null) => {
    if (!orderId) {
      setErrorMessage('Order is missing a database ID and cannot be sealed.');
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/orders/' + encodeURIComponent(String(orderId)), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ fulfilment_status: 'SEALED_READY' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || `Could not seal order ${orderRef || orderId}.`);
        return;
      }
      setStatusMessage(`Order ${orderRef || orderId} tamper-sealed and sent to /rider.`);
      await refreshAll();
    } catch {
      setErrorMessage('Network error sealing order.');
    }
  };
  const handleUpdateRxStatus = async (rxCode: string, nextStatus: 'APPROVED' | 'REJECTED') => {
if (!supabaseUrl || !supabaseAnonKey) {
  setErrorMessage('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  return;
}

setUpdatingRxCode(rxCode);
setErrorMessage(null);
setStatusMessage(null);

const reviewer = 'Pharm. Shittu Muhammed Tajudeen (PCN Reg: 023537)';
const reviewedAt = new Date().toISOString();
const endpoint = `/api/prescriptions/${encodeURIComponent(rxCode)}`;

try {
  const res = await fetch(endpoint, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: nextStatus,
      notes: `Reviewed by ${reviewer}`,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || 'Failed to update prescription status.');
  }

  setPrescriptions((prev) =>
    prev.map((row) =>
      row.rx_code === rxCode
        ? { ...row, status: nextStatus, reviewed_by: reviewer, reviewed_at: reviewedAt }
        : row
    )
  );
  setStatusMessage(`${rxCode} marked as ${nextStatus} by ${reviewer}.`);
  await loadPrescriptions();
} catch (err) {
  setErrorMessage(err instanceof Error ? err.message : 'Unable to update prescription status.');
} finally {
  setUpdatingRxCode(null);
}
};

  const pendingRxCount = useMemo(
    () =>
      prescriptions.filter(
        (rx) => (rx.status || '').trim().toUpperCase() === 'PENDING_REVIEW'
      ).length,
    [prescriptions]
  );

  const filteredPrescriptions = useMemo(() => {
    const q = rxSearch.trim().toLowerCase();
    const list = prescriptions.filter((rx) => {
      const status = (rx.status || 'PENDING_REVIEW').trim().toUpperCase();
      if (rxStatusFilter !== 'ALL' && status !== rxStatusFilter) return false;
      if (!q) return true;
      const haystack = [
        rx.rx_code,
        rx.patient_name,
        rx.patient_phone,
        rx.prescriber_name,
        rx.prescriber_reg_no,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
    return [...list].sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return rxStatusFilter === 'PENDING_REVIEW' ? ta - tb : tb - ta;
    });
  }, [prescriptions, rxStatusFilter, rxSearch]);

  const paidGrossSales = useMemo(
    () =>
      orders
        .filter((o) => (o.payment_status || 'PAID').toUpperCase() === 'PAID')
        .reduce((sum, o) => sum + Number(o.total_amount || 0), 0),
    [orders]
  );

  const awaitingDispatchCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.payment_status || '').toUpperCase() === 'PAID' &&
          !['DISPATCHED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'COMPLETED_POS'].includes(
            (o.fulfilment_status || '').toUpperCase()
          )
      ).length,
    [orders]
  );

  const lowOrExpiringCount = useMemo(() => {
    if (nowMs === null) return 0;
    const cutoff = nowMs + 90 * 24 * 60 * 60 * 1000;
    return inventory.filter((item) => {
      const lowStock = Number(item.stock_qty ?? 999) <= 5;
      const expTime = item.expiry_date ? Date.parse(item.expiry_date) : NaN;
      const expiringSoon = !Number.isNaN(expTime) && expTime <= cutoff;
      return lowStock || expiringSoon;
    }).length;
  }, [inventory, nowMs]);

  const exportCsv = (filename: string, rows: Array<Record<string, unknown>>) => {
    const headers = rows.length ? Object.keys(rows[0]) : ['empty'];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [
      headers.map(escape).join(','),
      ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleRecordPosSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabaseUrl || !supabaseAnonKey) {
      setErrorMessage('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.');
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);

    const ref = `POS-${Math.floor(1000 + Math.random() * 9000)}`;
    const res = await fetch('/api/pos/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        order_ref: ref,
        channel: 'POS',
        payment_confirmed: true,
        payment_status: 'PAID',
        fulfilment_status: 'COMPLETED_POS',
        payment_gateway: 'POS_TERMINAL_TRANSFER',
        delivery_zone: 'WALK_IN',
        delivery_address: '8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria',
        customer_name: `Walk-in (${posSku} x${posQty}) [${posPharmacistRef.trim() || 'Supervised'}]`,
        customer_phone: 'POS-COUNTER',
        total_amount: Number(posAmount) * Number(posQty),
        items: [{ sku: posSku, quantity: Number(posQty), unit_price: Number(posAmount) }],
      }),
    });

    if (!res.ok) {
      setErrorMessage(`POS insert failed (${res.status}): ${await res.text()}`);
      return;
    }
    setStatusMessage(`Recorded counter sale ${ref}.`);
    await loadOrders();
  };


  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-emerald-950 text-emerald-50 border-b border-emerald-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <BadgeCheck className="w-4 h-4" />
              {sessionRole !== 'MANAGER' && (<span>Pharm. Shittu Muhammed Tajudeen (PCN Reg: 023537) &middot; Online</span>)}
            </div>
            <h1 className="text-xl font-extrabold text-white mt-0.5">
              {sessionRole === 'MANAGER' ? 'Manager Control Portal' : sessionRole === 'STAFF' ? 'Counter & POS Control Portal' : sessionRole === 'RIDER' ? 'Dispatch Rider Portal' : 'Superintendent Pharmacist Control Portal'}
            </h1>
            <p className="text-xs text-emerald-200/80">
              Rukayyah Pharmacy &middot; 8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <a
              href="/"
              className="px-3.5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white"
            >
              Storefront
            </a>
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {SHOW_PHARMACIST_PRICING && (<button
              type="button"
              onClick={() =>
                exportCsv(
                  'rukayyah-inventory.csv',
                  inventory as unknown as Array<Record<string, unknown>>
                )
              }
              className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Inventory CSV
            </button>)}
            {SHOW_PHARMACIST_FINANCIALS && (<button
              type="button"
              onClick={() =>
                exportCsv(
                  'rukayyah-financials.csv',
                  orders as unknown as Array<Record<string, unknown>>
                )
              }
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Financial CSV
            </button>)}
            {isManager && (<CreateAdminModal onCreated={(createdEmail, createdRole) => setStatusMessage(`Created ${createdRole} account for ${createdEmail}.`)} />)}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {isManager && (<div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Paid Gross Sales</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">
              &#8358;{paidGrossSales.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
            </p>
          </div>
          )}
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Paid Orders Awaiting Dispatch</p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1">{awaitingDispatchCount}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Pending Prescriptions</p>
            <p className="text-2xl font-extrabold text-amber-600 mt-1">{pendingRxCount}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Low Stock / &le;90d Expiry</p>
            <p className="text-2xl font-extrabold text-rose-600 mt-1">{lowOrExpiringCount}</p>
          </div>
        </section>

        {statusMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-950">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-950 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 text-xs font-bold">
          {canUsePacking && (
            <button type="button" onClick={() => setActiveTab('packing')} className={`px-4 py-2 rounded-xl inline-flex items-center gap-1.5 ${activeTab === 'packing' ? 'bg-emerald-800 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
              <PackageCheck className="w-4 h-4" /> Packing &amp; Seal Gate
            </button>
          )}
          {isManager && (
            <button type="button" onClick={() => setActiveTab('inventory')} className={`px-4 py-2 rounded-xl inline-flex items-center gap-1.5 ${activeTab === 'inventory' ? 'bg-emerald-800 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
              <Boxes className="w-4 h-4" /> Inventory (+30% Markup)
            </button>
          )}
          {canUsePos && (
            <button type="button" onClick={() => setActiveTab('pos')} className={`px-4 py-2 rounded-xl inline-flex items-center gap-1.5 ${activeTab === 'pos' ? 'bg-emerald-800 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
              <Store className="w-4 h-4" /> Samaru Counter POS
            </button>
          )}
          {canViewPrescriptions && (
            <button type="button" onClick={() => setActiveTab('prescriptions')} className={`px-4 py-2 rounded-xl inline-flex items-center gap-1.5 ${activeTab === 'prescriptions' ? 'bg-emerald-800 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
              <FileText className="w-4 h-4" /> Prescriptions ({pendingRxCount})
            </button>
          )}
        </nav>

        {canViewPrescriptions && activeTab === 'prescriptions' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 font-extrabold text-slate-900">
                <FileText className="w-4 h-4 text-emerald-700" />
                <h2>Prescription Review</h2>
              </div>
              <span className="text-xs text-slate-500 font-semibold">
                {filteredPrescriptions.length} shown of {prescriptions.length} &middot; {pendingRxCount} pending
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(['PENDING_REVIEW', 'APPROVED', 'DISPENSED', 'REJECTED', 'ALL'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setRxStatusFilter(status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      rxStatusFilter === status
                        ? 'bg-emerald-800 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {status === 'PENDING_REVIEW' ? `Pending (${pendingRxCount})` : status}
                  </button>
                ))}
              </div>
              <input
                type="search"
                value={rxSearch}
                onChange={(e) => setRxSearch(e.target.value)}
                placeholder="Search RX code, patient, phone..."
                className="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="space-y-3">
              {filteredPrescriptions.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No prescriptions match this filter.
                </p>
              ) : (
              filteredPrescriptions.map((rx) => {
                const normalizedStatus = (rx.status || 'PENDING_REVIEW').trim().toUpperCase();
                const isBusy = updatingRxCode === rx.rx_code;
                const badgeClass =
                  normalizedStatus === 'APPROVED' || normalizedStatus === 'DISPENSED'
                    ? 'bg-emerald-100 text-emerald-900'
                    : normalizedStatus === 'REJECTED'
                    ? 'bg-rose-100 text-rose-900'
                    : 'bg-amber-100 text-amber-900';

              

  return (
                  <div
                    key={rx.id ?? rx.rx_code}
                    className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-sm text-slate-900">
                          {rx.rx_code}
                        </span>
                        <span className={`px-2 py-0.5 rounded font-bold text-[11px] ${badgeClass}`}>
                          {normalizedStatus}
                        </span>
                      </div>
                      <p className="text-slate-700 font-medium">
                        {rx.patient_name}
                    {rx.patient_phone ? ` \u00B7 ${rx.patient_phone}` : ''}
                      </p>
                      <p className="text-slate-600">
                        Prescriber: {rx.prescriber_name}
                        {rx.prescriber_reg_no ? ` (${rx.prescriber_reg_no})` : ''}
                      </p>
                      {rx.hospital_address && (
                        <p className="text-slate-500">{rx.hospital_address}</p>
                      )}
                      {rx.notes && <p className="text-slate-600">Notes: {rx.notes}</p>}

                      <div className="pt-1">
                        {rx.file_url ? (
                          <a
                            href={rx.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-700 font-bold underline inline-flex items-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            View prescription file
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-slate-500 font-medium">No file attached</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={buildPrescriptionWhatsAppUrl(rx)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Share2 className="w-4 h-4" />
                        Share Status
                      </a>
                      <button
                        type="button"
                        disabled={isBusy || normalizedStatus === 'APPROVED'}
                        onClick={() => void handleUpdateRxStatus(rx.rx_code, 'APPROVED')}
                        className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {isBusy ? 'Saving...' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || normalizedStatus === 'REJECTED'}
                        onClick={() => void handleUpdateRxStatus(rx.rx_code, 'REJECTED')}
                        className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              }))}
            </div>
          </section>
        )}

        {canUsePacking && activeTab === 'packing' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-extrabold text-slate-900">
              Pre-Dispatch Tamper-Seal &amp; Cold-Chain Gate ({orders.length} total order(s))
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {filteredOrders.map((order) => (
                <div key={order.id ?? order.order_ref} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-mono font-bold text-slate-900">{order.order_ref}</p>
                    <p className="text-slate-500">
                      {order.channel || 'WEB'} \u00B7 {order.payment_status || 'PENDING_PAYMENT'} \u00B7{' '}
                      {order.fulfilment_status || 'PENDING'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-extrabold text-slate-900">
                      &#8358;{Number(order.total_amount || 0).toLocaleString('en-NG')}
                    </p>
                    {(() => {
                      const ch = String(order.channel || '').toUpperCase();
                      const ref = String(order.order_ref || '').toUpperCase();
                      const isWalkIn = ch === 'POS_STORE' || ch === 'WALK_IN' || ref.startsWith('POS-');
                      const isPaidPending =
                        String(order.payment_status || '').toUpperCase() === 'PAID' &&
                        String(order.fulfilment_status || 'PENDING_PACKING').toUpperCase() === 'PENDING_PACKING';
                      if (!isPaidPending) return null;
                      if (isWalkIn) {
                        return (
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold">
                            Counter Completed
                          </span>
                        );
                      }
                      return (
                        <button
                          type="button"
                          onClick={() => void handleSealOrder(order.id, order.order_ref)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-bold hover:bg-emerald-900"
                        >
                          Seal for Dispatch
                        </button>
                      );
                    })()}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {isManager && activeTab === 'inventory' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-extrabold text-slate-900">Inventory (+30% Markup)</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const cost = Number(fd.get('cost_price') || 0);
                const item = {
                  sku: String(fd.get('sku') || '').trim(),
                  name: String(fd.get('name') || '').trim(),
                  cost_price: cost,
                  retail_price: applyMarkup(cost),
                  stock_qty: Number(fd.get('stock_qty') || 0),
                  cold_chain_fee: Number(fd.get('cold_chain_fee') || 0),
                  expiry_date: String(fd.get('expiry_date') || '').trim() || null,
                };
                const res = await fetch('/api/inventory', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(item),
                });
                const data = await res.json().catch(() => ({}));
                setStatusMessage(res.ok ? `Saved ${item.sku} (+30% markup).` : (data.error || 'Inventory save failed.'));
                if (res.ok) { e.currentTarget.reset(); await loadInventory(); }
              }}
              className="grid grid-cols-2 md:grid-cols-6 gap-2 pt-2 border-t border-slate-100 text-xs"
            >
              <input name="sku" required placeholder="SKU" className="rounded border px-2 py-1.5" />
              <input name="name" required placeholder="Medicine name" className="rounded border px-2 py-1.5 col-span-2" />
              <input name="cost_price" type="number" step="0.01" min="0" required placeholder="Cost (NGN)" className="rounded border px-2 py-1.5" />
              <input name="stock_qty" type="number" min="0" required placeholder="Qty" className="rounded border px-2 py-1.5" />
              <button type="submit" className="rounded bg-emerald-800 text-white font-semibold px-3 py-1.5">Add / +30%</button>
              <input name="cold_chain_fee" type="number" step="0.01" min="0" placeholder="Cold-chain fee" className="rounded border px-2 py-1.5" />
              <input name="expiry_date" type="date" className="rounded border px-2 py-1.5" />
              <label className="col-span-2 md:col-span-4 inline-flex items-center gap-2 text-slate-600">
                <span>CSV Upload
            <a
  href="/templates/rukayyah_inventory_bulk_upload_template.csv"
  download="rukayyah_inventory_bulk_upload_template.csv"
  className="text-xs font-medium text-emerald-700 underline hover:text-emerald-900"
>
  Download CSV Template
</a> (sku,name,cost_price,stock_qty,cold_chain_fee,expiry_date):</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const lines = (await file.text()).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                    const headers = lines[0].split(',').map((h) => h.trim());
                    const items = lines.slice(1).map((line) => {
                      const cols = line.split(',').map((c) => c.trim());
                      const row: Record<string, string> = {};
                      headers.forEach((h, i) => { row[h] = cols[i] ?? ''; });
                      return row;
                    });
                    const res = await fetch('/api/inventory', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ items }),
                    });
                    const data = await res.json().catch(() => ({}));
                    setStatusMessage(res.ok ? `Uploaded ${data.count ?? items.length} SKU(s).` : (data.error || 'CSV upload failed.'));
                    if (res.ok) await loadInventory();
                    e.target.value = '';
                  }}
                />
              </label>
            </form>
            {inventory.length === 0 ? (
              <p className="text-xs text-slate-500">No inventory rows returned from Supabase.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {inventory.map((item) => (
                  <div key={item.id ?? item.sku} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">{item.name}</p>
                      <p className="font-mono text-slate-500">{item.sku}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-extrabold text-emerald-800">
                    &#8358;{(Number(item.selling_price ?? item.retail_price ?? item.unit_price ?? 0) || (Number(item.cost_price ?? 0) * 1.3 + Number(item.cold_chain_fee ?? 0))).toLocaleString('en-NG')}
                      </p>
                      <p className="text-slate-500">Qty: {item.stock_qty ?? 0}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {canUsePos && activeTab === 'pos' && (
          <SamaruCounterPos
            surface="ADMIN_TAB"
            catalog={inventory.map((row) => {
              const r = row as unknown as Record<string, unknown>;
              return {
                id: String(r.id ?? r.product_id ?? r.sku ?? ""),
                sku: String(r.sku ?? ""),
                name: String(r.name ?? r.product_name ?? r.sku ?? ""),
                unitPrice: resolveRetailPrice(r),
                stockQty: Number(r.stock_qty ?? r.quantity ?? r.stock ?? 0),
                coldChainFee: Number(r.cold_chain_fee ?? 0),
                requiresRx: Boolean(r.requires_rx ?? false),
                pcn24InStoreOnly: Boolean(r.pcn24_in_store_only ?? false),
              };
            })}
            onCommitted={() => {
              void loadInventory();
              void loadOrders();
            }}
          />
        )}
      
      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-emerald-900 px-3 py-1.5 text-sm font-medium text-white">
            Staff &amp; Users
          </span>
          <span className="text-xs text-slate-500">
            Manager-only provisioning (preserves Pharmacist, POS, and Rider role gates)
          </span>
        </div>
        <AdminUserProvisioner />
      </section>
    </main>
    </div>
  );
}





