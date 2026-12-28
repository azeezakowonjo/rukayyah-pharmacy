'use client';

import { useCallback, useEffect, useState } from 'react';

type PrescriptionRow = {
  id?: string;
  rx_code: string;
  dispensed_order_ref?: string | null;
  patient_name?: string | null;
  status?: string | null;
  pharmacist_notes?: string | null;
  file_url?: string | null;
  created_at?: string | null;
};

export default function PharmacistPortalPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authedUser, setAuthedUser] = useState<string | null>(null);
  const [items, setItems] = useState<PrescriptionRow[]>([]);
  const [notesByRx, setNotesByRx] = useState<Record<string, string>>({});
  const [busyRx, setBusyRx] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch('/api/prescriptions', {
        cache: 'no-store',
        credentials: 'include',
      });
      if (res.status === 401 || res.status === 403) {
        setAuthedUser(null);
        setItems([]);
        return;
      }
      const data = (await res.json()) as {
        userEmail?: string;
        prescriptions?: PrescriptionRow[];
        rows?: PrescriptionRow[];
      };
      const rows = Array.isArray(data.prescriptions) ? data.prescriptions : Array.isArray(data.rows) ? data.rows : [];
      const pending = rows.filter((r) => {
        const st = String(r.status || 'PENDING_REVIEW').trim().toUpperCase();
        return st === 'PENDING' || st === 'PENDING_REVIEW';
      });
      if (data.userEmail) setAuthedUser(data.userEmail);
      setItems(pending);
    } catch {
      setMessage('Unable to load pending prescriptions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch('/api/auth/pharmacist-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json()) as { error?: string; email?: string };
      if (!res.ok) {
        setMessage(data.error ?? 'Sign-in failed.');
        return;
      }
      setPassword('');
      setAuthedUser(data.email ?? email.trim());
      await loadQueue();
    } catch {
      setMessage('Network error during sign-in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch('/api/auth/pharmacist-logout', {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      setAuthedUser(null);
      setItems([]);
      setLoading(false);
    }
  }

  async function handleDecision(rxCode: string, status: 'APPROVED' | 'REJECTED') {
    setBusyRx(rxCode);
    setMessage(null);
    try {
      const res = await fetch(`/api/prescriptions/${encodeURIComponent(rxCode)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          status,
          notes: (notesByRx[rxCode] || '').trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMessage(data.error ?? 'Could not update prescription.');
        return;
      }
      setMessage(`Prescription ${rxCode} marked ${status}.`);
      await loadQueue();
    } catch {
      setMessage('Network error saving prescription decision.');
    } finally {
      setBusyRx(null);
    }
  }

  if (!authedUser) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <form
          onSubmit={(e) => void handleLogin(e)}
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm"
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Rukayyah Pharmacy • Clinical Review
            </p>
            <h1 className="text-lg font-extrabold text-slate-900">Remote Pharmacist Login</h1>
            <p className="text-xs text-slate-500 mt-1">
              Prescription queue only—no POS or financial access.
            </p>
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {message && <p className="text-xs font-semibold text-rose-700">{message}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-800 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In to Review Queue'}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 max-w-4xl mx-auto space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-base font-extrabold text-slate-900">Pending Prescriptions</h1>
          <p className="text-xs text-slate-500">Signed in as {authedUser}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadQueue()}
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Sign Out
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {message}
        </div>
      )}

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            No pending prescriptions awaiting approval.
          </div>
        ) : (
          items.map((rx) => {
            const busy = busyRx === rx.rx_code;
            return (
              <div
                key={rx.rx_code}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs font-bold text-slate-900">{rx.rx_code}</p>
                    <p className="text-xs text-slate-600">
                      {rx.patient_name ?? 'Patient'}
                      {rx.dispensed_order_ref ? ` • ${rx.dispensed_order_ref}` : ''}
                    </p>
                    {rx.file_url && (
                      <a
                        href={rx.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block mt-1 text-[11px] font-bold text-emerald-800 underline"
                      >
                        View prescription file
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDecision(rx.rx_code, 'APPROVED')}
                      className="rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-900 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDecision(rx.rx_code, 'REJECTED')}
                      className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-extrabold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={notesByRx[rx.rx_code] ?? rx.pharmacist_notes ?? ''}
                  onChange={(e) =>
                    setNotesByRx((prev) => ({ ...prev, [rx.rx_code]: e.target.value }))
                  }
                  placeholder="Optional pharmacist clinical note..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-700"
                />
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}