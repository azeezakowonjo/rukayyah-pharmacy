'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

interface PrescriptionItem {
  id: string;
  patient_name: string | null;
  patient_phone: string | null;
  file_path: string | null;
  file_url: string | null;
  notes: string | null;
  status: string;
  created_at: string | null;
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

export default function PrescriptionUploadPage() {
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lastSubmittedId, setLastSubmittedId] = useState<string | null>(null);

  const [lookupQuery, setLookupQuery] = useState('');
  const [records, setRecords] = useState<PrescriptionItem[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);

  const fetchPrescriptions = useCallback(async (filterPhone?: string) => {
    setLoadingRecords(true);
    try {
      let query = supabase
        .from('prescriptions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);

      const trimmed = (filterPhone ?? '').trim();
      if (trimmed) {
        query = query.ilike('patient_phone', `%${trimmed}%`);
      }

      const { data, error } = await query;
      if (!error && data) {
        setRecords(data as PrescriptionItem[]);
      }
    } finally {
      setLoadingRecords(false);
    }
  }, []);

  useEffect(() => {
    fetchPrescriptions();
  }, [fetchPrescriptions]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setFeedback(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setSelectedFile(null);
      setFeedback({
        type: 'err',
        text: 'Please choose a JPG, PNG, WebP image, or PDF file.',
      });
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      setFeedback({
        type: 'err',
        text: 'File size must be 8 MB or smaller.',
      });
      return;
    }

    setSelectedFile(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const cleanName = patientName.trim();
    const cleanPhone = patientPhone.trim();

    if (!cleanName || !cleanPhone) {
      setFeedback({
        type: 'err',
        text: 'Enter both patient full name and phone/WhatsApp number.',
      });
      return;
    }

    if (!selectedFile) {
      setFeedback({
        type: 'err',
        text: 'Select a prescription image or PDF before submitting.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const safeExt =
        selectedFile.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ||
        'bin';
      const cleanPhoneSlug = cleanPhone.replace(/[^0-9+]/g, '') || 'patient';
      const storagePath = `${cleanPhoneSlug}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from('prescriptions')
        .upload(storagePath, selectedFile, {
          cacheControl: '3600',
          upsert: false,
          contentType: selectedFile.type,
        });

      if (uploadError) {
        setFeedback({
          type: 'err',
          text: `Storage upload failed: ${uploadError.message}`,
        });
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from('prescriptions')
        .getPublicUrl(storagePath);

      const fileUrl = publicUrlData?.publicUrl ?? null;

      const { data: insertedRow, error: insertError } = await supabase
        .from('prescriptions')
        .insert([
          {
            patient_name: cleanName,
            patient_phone: cleanPhone,
            file_path: storagePath,
            file_url: fileUrl,
            notes: notes.trim() || null,
            status: 'PENDING',
          },
        ])
        .select()
        .single();

      if (insertError) {
        setFeedback({
          type: 'err',
          text: `Uploaded file, but could not save prescription record: ${insertError.message}`,
        });
        return;
      }

      const createdId = insertedRow?.id ? String(insertedRow.id) : null;
      setLastSubmittedId(createdId);
      setFeedback({
        type: 'ok',
        text: createdId
          ? `Prescription submitted (Status: PENDING). Reference ID: ${createdId}`
          : 'Prescription submitted with status PENDING.',
      });

      setPatientName('');
      setNotes('');
      setSelectedFile(null);
      setLookupQuery(cleanPhone);
      await fetchPrescriptions(cleanPhone);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    fetchPrescriptions(lookupQuery);
  };

  const renderStatusBadge = (status: string) => {
    const normalized = (status || 'PENDING').toUpperCase();
    if (normalized === 'APPROVED') {
      return (
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
          APPROVED
        </span>
      );
    }
    if (normalized === 'REJECTED') {
      return (
        <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-900">
          REJECTED
        </span>
      );
    }
    return (
      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
        PENDING
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-emerald-900 text-white shadow">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
          <div>
            <h1 className="text-xl font-bold">
              Rukayyah Pharmacy — Prescription Upload &amp; Status Tracker
            </h1>
            <p className="text-xs text-emerald-200">
              8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria • Pharmacist Review Required for Rx Items
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <a
              href="/"
              className="rounded-lg bg-emerald-800 px-3 py-1.5 text-white hover:bg-emerald-700"
            >
              Storefront
            </a>
            <a
              href="/admin"
              className="rounded-lg border border-emerald-300 px-3 py-1.5 text-white hover:bg-emerald-800"
            >
              Admin Portal
            </a>
          </div>
        </div>
      </header>

      {feedback && (
        <div
          className={`border-b px-4 py-3 text-center text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-rose-200 bg-rose-50 text-rose-950'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-4 py-8 lg:grid-cols-2 sm:px-6">
        {/* Upload Prescription Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Upload a Prescription</h2>
          <p className="mt-1 text-xs text-slate-500">
            Upload a clear photo or PDF (JPG, PNG, WebP, PDF — max 8 MB). Your status starts as PENDING.
          </p>

          <form onSubmit={handleUploadSubmit} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Patient Full Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Amina Yusuf"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Phone / WhatsApp Number
              </label>
              <input
                type="tel"
                required
                placeholder="e.g. 0803 000 0000"
                value={patientPhone}
                onChange={(e) => setPatientPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Prescription Image or PDF
              </label>
              <input
                type="file"
                required
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleFileChange}
                className="mt-1 block w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:px-3 file:py-1.5 file:font-semibold file:text-white hover:file:bg-emerald-800"
              />
              {selectedFile && (
                <p className="mt-1 text-[11px] text-slate-600">
                  Selected: <strong>{selectedFile.name}</strong> (
                  {Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Notes for Pharmacist (Optional)
              </label>
              <textarea
                rows={3}
                placeholder="Mention allergies, dosage questions, or delivery preference..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:bg-slate-300"
            >
              {submitting ? 'Uploading Prescription...' : 'Submit Prescription'}
            </button>
          </form>

          {lastSubmittedId && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-950">
              Latest Reference ID: <span className="font-mono font-bold">{lastSubmittedId}</span>
            </div>
          )}
        </section>

        {/* Track Prescription Status */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Track Prescription Status</h2>
              <p className="mt-1 text-xs text-slate-500">
                Search by phone number or refresh to see PENDING, APPROVED, or REJECTED updates
              </p>
            </div>
            <button
              type="button"
              onClick={() => fetchPrescriptions(lookupQuery)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>

          <form onSubmit={handleLookup} className="mt-4 flex gap-2">
            <input
              type="text"
              placeholder="Filter by phone number (or leave blank for recent)..."
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Check
            </button>
          </form>

          <div className="mt-4 max-h-[28rem] space-y-3 overflow-y-auto">
            {loadingRecords ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                Loading prescription records...
              </p>
            ) : records.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                No matching prescriptions found.
              </p>
            ) : (
              records.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {item.patient_name || 'Patient'}
                      </p>
                      <p className="text-slate-600">{item.patient_phone || 'No phone'}</p>
                    </div>
                    {renderStatusBadge(item.status)}
                  </div>

                  {item.notes && (
                    <p className="mt-2 text-slate-700">Notes: {item.notes}</p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px] text-slate-500">
                    <span className="font-mono">ID: {item.id}</span>
                    {item.created_at && (
                      <span>{new Date(item.created_at).toLocaleString()}</span>
                    )}
                  </div>

                  {item.file_url && (
                    <div className="mt-2">
                      <a
                        href={item.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-emerald-800 underline hover:text-emerald-950"
                      >
                        View Uploaded File
                      </a>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}