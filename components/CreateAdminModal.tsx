'use client';

import { useState } from 'react';

export function CreateAdminModal({ onCreated }: { onCreated?: (email: string, role: string) => void }) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'MANAGER' | 'PHARMACIST' | 'STAFF'>('MANAGER');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          role,
        }),
      });
      const data = (await res.json()) as { error?: string; email?: string; role?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not create account.');
        return;
      }
      const createdEmail = data.email ?? email.trim();
      const createdRole = data.role ?? role;
      setDone(`Created ${createdRole} account for ${createdEmail}.`);
      setFullName('');
      setEmail('');
      setPassword('');
      onCreated?.(createdEmail, createdRole);
    } catch {
      setError('Network error while creating account.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setError(null);
          setDone(null);
          setOpen(true);
        }}
        className="rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-900"
      >
        + Create Admin
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h2 className="text-sm font-extrabold text-slate-900">Create Admin / Staff Account</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-xs font-bold text-slate-500 hover:text-slate-800"
          >
            Close
          </button>
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">Full Name</label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Dr. Amina Bello"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">Temporary Password (min 8 chars)</label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">Role</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'MANAGER' | 'PHARMACIST' | 'STAFF')}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="MANAGER">Admin / Manager (MANAGER)</option>
            <option value="PHARMACIST">Remote Pharmacist (PHARMACIST)</option>
            <option value="STAFF">Counter Staff (STAFF)</option>
          </select>
        </div>

        {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}
        {done && <p className="text-xs font-semibold text-emerald-800">{done}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-emerald-800 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            {busy ? 'Creating...' : 'Create Account'}
          </button>
        </div>
      </form>
    </div>
  );
}