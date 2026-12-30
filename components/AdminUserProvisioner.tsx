'use client';

import { useEffect, useState } from 'react';

type StaffRole =
  | 'MANAGER'
  | 'SUPERINTENDENT_PHARMACIST'
  | 'REMOTE_PHARMACIST'
  | 'CASHIER'
  | 'RIDER';

interface StaffRow {
  id: string;
  email: string;
  full_name: string;
  staff_role: StaffRole;
  session_role: string;
  pcn_license?: string | null;
  rider_code?: string | null;
  is_active: boolean;
}

export default function AdminUserProvisioner() {
  const [users, setUsers] = useState<StaffRow[]>([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('REMOTE_PHARMACIST');
  const [pcnLicense, setPcnLicense] = useState('');
  const [riderCode, setRiderCode] = useState('');
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function loadUsers() {
    const res = await fetch('/api/admin/users', { cache: 'no-store', credentials: 'include' });
    if (res.ok) {
      const data = await res.json();
      setUsers(Array.isArray(data.users) ? data.users : []);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    setLoading(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          staff_role: staffRole,
          pcn_license: pcnLicense || null,
          rider_code: riderCode || null,
          phone: phone || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Failed (${res.status})`);
        return;
      }
      setStatus(`Created ${data.user.full_name} (${data.user.staff_role}).`);
      setFullName('');
      setEmail('');
      setPassword('');
      setPcnLicense('');
      setRiderCode('');
      setPhone('');
      await loadUsers();
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Staff &amp; Portal Account Provisioning</h2>
        <p className="text-sm text-slate-600">
          Create Manager, Superintendent Pharmacist, Remote Pharmacist, Cashier, and Rider accounts.
        </p>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <input
          required
          placeholder="Full name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="rounded border px-3 py-2 text-sm"
        />
        <input
          required
          type="email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded border px-3 py-2 text-sm"
        />
        <input
          required
          type="password"
          minLength={8}
          placeholder="Temporary password (8+ chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="rounded border px-3 py-2 text-sm"
        />
        <select
          value={staffRole}
          onChange={(e) => setStaffRole(e.target.value as StaffRole)}
          className="rounded border px-3 py-2 text-sm"
        >
          <option value="MANAGER">Manager</option>
          <option value="SUPERINTENDENT_PHARMACIST">Superintendent Pharmacist</option>
          <option value="REMOTE_PHARMACIST">Remote Pharmacist</option>
          <option value="CASHIER">Cashier (POS / Staff)</option>
          <option value="RIDER">Rider (Dispatch)</option>
        </select>
        <input
          placeholder="PCN License (Pharmacists)"
          value={pcnLicense}
          onChange={(e) => setPcnLicense(e.target.value)}
          className="rounded border px-3 py-2 text-sm"
        />
        <input
          placeholder="Rider Code / Phone (Riders)"
          value={riderCode}
          onChange={(e) => setRiderCode(e.target.value)}
          className="rounded border px-3 py-2 text-sm"
        />
        <input
          placeholder="Phone (optional)"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="rounded border px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="md:col-span-2 rounded bg-emerald-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? 'Creating...' : 'Create User Account'}
        </button>
      </form>

      {status && <p className="text-sm text-emerald-700">{status}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b text-slate-500">
              <th className="py-2 pr-3">Name</th>
              <th className="py-2 pr-3">Email</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 pr-3">Portal Mapping</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b">
                <td className="py-2 pr-3">{u.full_name}</td>
                <td className="py-2 pr-3">{u.email}</td>
                <td className="py-2 pr-3">{u.staff_role}</td>
                <td className="py-2 pr-3">{u.session_role}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}