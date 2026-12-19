'use client';

import React, { useState } from 'react';
import {
  Upload,
  ShieldCheck,
  BadgeCheck,
  CheckCircle2,
  ArrowLeft,
  Search,
  FileText,
  Lock,
  X,
  Copy,
  Check,
  Share2,
} from 'lucide-react';

const supabaseUrl =
  typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_SUPABASE_URL
    ? process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '')
    : '';
const supabaseAnonKey =
  typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    : '';

interface PrescriptionRecordState {
  rx_code: string;
  patient_name: string;
  prescriber_name: string;
  status: string;
  dispensed_order_ref: string | null;
  expires_at: string;
  draft_note?: string;
}

function buildDraftNote(params: {
  rxCode: string;
  patientName: string;
  patientPhone: string;
  prescriberName: string;
  prescriberRegNo: string;
  hospitalAddress: string;
  fileUrl: string | null;
  notes: string;
}) {
  const lines = [
    'RUKAYYAH PHARMACY — PHARMACIST DRAFT NOTE',
    `RX Code: ${params.rxCode}`,
    `Patient: ${params.patientName} (${params.patientPhone})`,
    `Prescriber: ${params.prescriberName} (${params.prescriberRegNo})`,
    `Facility: ${params.hospitalAddress}`,
    `Attachment: ${params.fileUrl || 'None attached'}`,
    'Consent: NDPA 2023 explicit health-data consent recorded',
    'Status: PENDING_REVIEW (Single-fill, 6-month validity)',
  ];
  if (params.notes.trim()) {
    lines.push('', 'Submitted Clinical / Medication Notes:', `- ${params.notes.trim()}`);
  }
  return lines.join('\n');
}

export default function PrescriptionUploadPage() {
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [prescriberName, setPrescriberName] = useState('');
  const [prescriberRegNo, setPrescriberRegNo] = useState('');
  const [hospitalAddress, setHospitalAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ndpaConsent, setNdpaConsent] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [issuedRxCode, setIssuedRxCode] = useState<string | null>(null);
  const [generatedNote, setGeneratedNote] = useState('');
  const [copiedNote, setCopiedNote] = useState(false);
  const [copiedRxSummary, setCopiedRxSummary] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [localRecords, setLocalRecords] = useState<Record<string, PrescriptionRecordState>>({
    'RX-2041': {
      rx_code: 'RX-2041',
      patient_name: 'Zainab Bello',
      prescriber_name: 'Dr. Kabir Aliyu (ABUTH Shika)',
      status: 'APPROVED',
      dispensed_order_ref: null,
      expires_at: '2027-05-29',
    },
  });

  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<
    PrescriptionRecordState | { notFound: true } | null
  >(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  const copyTextWithFallback = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const handleCopyNote = async () => {
    if (!generatedNote) return;
    const ok = await copyTextWithFallback(generatedNote);
    if (ok) {
      setCopiedNote(true);
      setTimeout(() => setCopiedNote(false), 2000);
    }
  };

  const buildRxSummary = (rxCode: string) =>
    [
      'Rukayyah Pharmacy (Samaru, Zaria)',
      `RX Code: ${rxCode}`,
      'Status: PENDING_REVIEW (Awaiting Pharmacist Approval)',
      'Address: 8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria',
      'Supt. Pharmacist: Pharm. Shittu Muhammed Tajudeen (PCN Reg: 023537)',
    ].join('\n');

  const handleCopyRxSummary = async (rxCode: string) => {
    const ok = await copyTextWithFallback(buildRxSummary(rxCode));
    if (ok) {
      setCopiedRxSummary(true);
      setTimeout(() => setCopiedRxSummary(false), 2500);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setCopiedNote(false);
    setCopiedRxSummary(false);

    if (!ndpaConsent) {
      setErrorMsg('You must tick the NDPA 2023 health-data consent checkbox before uploading.');
      return;
    }

    setSubmitting(true);
    try {
      const rxCode = 'RX-' + Math.floor(2050 + Math.random() * 7900);
      let fileUrl: string | null = null;

      if (supabaseUrl && supabaseAnonKey) {
        if (selectedFile) {
          const ext = selectedFile.name.split('.').pop() || 'pdf';
          const storagePath = `${rxCode}-${Date.now()}.${ext}`;
          const uploadRes = await fetch(
            `${supabaseUrl}/storage/v1/object/prescriptions/${storagePath}`,
            {
              method: 'POST',
              headers: {
                apikey: supabaseAnonKey,
                Authorization: `Bearer ${supabaseAnonKey}`,
                'x-upsert': 'true',
              },
              body: selectedFile,
            }
          );

          if (uploadRes.ok) {
            fileUrl = `${supabaseUrl}/storage/v1/object/public/prescriptions/${storagePath}`;
          }
        }

        const insertRes = await fetch(`${supabaseUrl}/rest/v1/prescriptions`, {
          method: 'POST',
          headers: {
            apikey: supabaseAnonKey,
            Authorization: `Bearer ${supabaseAnonKey}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            rx_code: rxCode,
            patient_name: patientName.trim(),
            patient_phone: patientPhone.trim(),
            prescriber_name: prescriberName.trim(),
            prescriber_reg_no: prescriberRegNo.trim().toUpperCase(),
            hospital_address: hospitalAddress.trim(),
            file_url: fileUrl,
            notes: notes.trim() || null,
            ndpa_consent: true,
            status: 'PENDING_REVIEW',
          }),
        });

        if (!insertRes.ok) {
          const errText = await insertRes.text();
          throw new Error(errText || 'Failed to save prescription to Supabase.');
        }
      }

      const fullNote = buildDraftNote({
        rxCode,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        prescriberName: prescriberName.trim(),
        prescriberRegNo: prescriberRegNo.trim().toUpperCase(),
        hospitalAddress: hospitalAddress.trim(),
        fileUrl,
        notes,
      });

      const expiry = new Date();
      expiry.setMonth(expiry.getMonth() + 6);
      const expiryStr = expiry.toISOString().slice(0, 10);

      setLocalRecords((prev) => ({
        ...prev,
        [rxCode]: {
          rx_code: rxCode,
          patient_name: patientName.trim(),
          prescriber_name: prescriberName.trim(),
          status: 'PENDING_REVIEW',
          dispensed_order_ref: null,
          expires_at: expiryStr,
          draft_note: fullNote,
        },
      }));

      setIssuedRxCode(rxCode);
      setGeneratedNote(fullNote);
      setPatientName('');
      setPatientPhone('');
      setPrescriberName('');
      setPrescriberRegNo('');
      setHospitalAddress('');
      setNotes('');
      setSelectedFile(null);
      setNdpaConsent(false);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to submit prescription.';
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = lookupCode.trim().toUpperCase();
    if (!clean) return;

    setLookupLoading(true);
    setLookupResult(null);

    if (supabaseUrl && supabaseAnonKey) {
      try {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/prescriptions?rx_code=eq.${encodeURIComponent(
            clean
          )}&select=rx_code,patient_name,prescriber_name,status,dispensed_order_ref,expires_at&limit=1`,
          {
            headers: {
              apikey: supabaseAnonKey,
              Authorization: `Bearer ${supabaseAnonKey}`,
            },
          }
        );

        if (res.ok) {
          const rows = await res.json();
          if (Array.isArray(rows) && rows.length > 0) {
            const localMatch = localRecords[clean];
            setLookupResult({
              ...rows[0],
              draft_note: localMatch?.draft_note,
            });
            setLookupLoading(false);
            return;
          }
        }
      } catch {
        // Fall back to local state if offline
      }
    }

    setLookupResult(localRecords[clean] || { notFound: true });
    setLookupLoading(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      <div className="bg-emerald-950 text-emerald-50 text-xs py-2.5 px-4 border-b border-emerald-800">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-emerald-300">
            <BadgeCheck className="w-4 h-4 shrink-0" />
            <span>
              Supt. Pharmacist: Pharm. Shittu Muhammed Tajudeen (PCN Reg: 023537 • Licence: KAD20261BD45)
            </span>
          </div>
          <a
            href="/"
            className="px-3 py-1 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Storefront
          </a>
        </div>
      </div>

      <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 flex-1 grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-800 text-white flex items-center justify-center">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">
                  Upload Doctor&apos;s Prescription (PCN 2026 &amp; NDPA 2023)
                </h1>
                <p className="text-xs text-slate-500">
                  Required before purchasing Prescription-Only Medicines (POMs). Controlled drugs require in-person presentation at Samaru.
                </p>
              </div>
            </div>
          </div>

          {issuedRxCode && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-emerald-950 flex items-center gap-1.5 text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700" /> Prescription Submitted!
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIssuedRxCode(null);
                    setGeneratedNote('');
                    setCopiedRxSummary(false);
                  }}
                >
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>
              <p className="text-slate-700">Your Prescription Reference Code is:</p>
              <div className="p-3 rounded-xl bg-white border border-emerald-200 font-mono text-lg font-extrabold text-emerald-900">
                {issuedRxCode}
              </div>

              <div className="p-3 rounded-xl bg-white border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-emerald-950">
                    Save &amp; Share Your RX Reference
                  </span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                    PENDING_REVIEW
                  </span>
                </div>
                <p className="text-slate-600">
                  Keep this summary so you can check approval or paste {issuedRxCode} at POM checkout.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyRxSummary(issuedRxCode)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5"
                  >
                    {copiedRxSummary ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied RX Summary
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy RX Summary
                      </>
                    )}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(buildRxSummary(issuedRxCode))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share on WhatsApp
                  </a>
                </div>
              </div>

              {generatedNote && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      Automated Pharmacist Draft Note
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyNote}
                      className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold inline-flex items-center gap-1 hover:bg-emerald-100"
                    >
                      {copiedNote ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy Note
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={10}
                    value={generatedNote}
                    className="w-full p-3 rounded-xl bg-white border border-emerald-200 font-mono text-[11px] text-slate-800"
                  />
                </div>
              )}

              <p className="text-slate-600">
                Once our Superintendent Pharmacist approves <strong>{issuedRxCode}</strong> in the Admin Portal, enter this code at Storefront checkout (valid for 6 months, single-fill only).
              </p>
              <div className="pt-1 flex gap-2">
                <a
                  href="/admin"
                  className="px-3.5 py-2 rounded-xl bg-slate-900 text-white font-bold"
                >
                  Open Admin to Approve →
                </a>
                <a
                  href="/"
                  className="px-3.5 py-2 rounded-xl bg-emerald-800 text-white font-bold"
                >
                  Return to Storefront
                </a>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-900">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Patient Full Name *</label>
                <input
                  type="text"
                  required
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="e.g., Zainab Bello"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Patient Phone / WhatsApp *</label>
                <input
                  type="tel"
                  required
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  placeholder="e.g., 0806 771 2044"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Prescriber&apos;s Full Name (Nigerian Licensed) *
                </label>
                <input
                  type="text"
                  required
                  value={prescriberName}
                  onChange={(e) => setPrescriberName(e.target.value)}
                  placeholder="e.g., Dr. Kabir Aliyu"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Prescriber MDCN / Reg. No. *
                </label>
                <input
                  type="text"
                  required
                  value={prescriberRegNo}
                  onChange={(e) => setPrescriberRegNo(e.target.value)}
                  placeholder="e.g., MDCN/R/48219"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Hospital / Clinic Name &amp; Nigerian Address *
              </label>
              <input
                type="text"
                required
                value={hospitalAddress}
                onChange={(e) => setHospitalAddress(e.target.value)}
                placeholder="e.g., ABU Teaching Hospital (ABUTH), Shika, Zaria"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Upload Prescription Scan / Photo (PDF, JPG, PNG)
              </label>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-50 file:text-emerald-800"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Medication &amp; Clinical Notes (Allergies / Duration)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="List prescribed drugs, dosage duration, and any known drug allergies..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-[11px] text-slate-700">
              <input
                type="checkbox"
                required
                checked={ndpaConsent}
                onChange={(e) => setNdpaConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>NDPA 2023 Explicit Health-Data Consent:</strong> I consent to Rukayyah Pharmaceutical Ltd. processing my prescription and health records solely for clinical verification, single-fill dispensing, and 5-year statutory retention under PCN Electronic Pharmacy Regulations (2026).
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting || !ndpaConsent}
              className="w-full py-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 text-white font-extrabold flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Uploading Prescription...' : 'Submit Prescription & Generate RX Code'}</span>
            </button>
          </form>
        </div>

        <aside className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 border-b border-slate-100 pb-3">
            <FileText className="w-4 h-4 text-emerald-700" />
            <span>Check Prescription Status</span>
          </div>

          <form onSubmit={handleTrackStatus} className="space-y-2.5">
            <input
              type="text"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="Enter RX Code (e.g., RX-2041)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
            />
            <button
              type="submit"
              disabled={lookupLoading}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{lookupLoading ? 'Checking...' : 'Check Status'}</span>
            </button>
          </form>

          {lookupResult && (
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
              {'notFound' in lookupResult ? (
                <p className="text-rose-700 font-bold">No prescription found with that code.</p>
              ) : (
                <>
                  <p className="font-mono font-extrabold text-slate-900">{lookupResult.rx_code}</p>
                  <p>
                    Patient: <strong>{lookupResult.patient_name}</strong>
                  </p>
                  <p>Prescriber: {lookupResult.prescriber_name}</p>
                  <p>
                    Status:{' '}
                    <span className="font-extrabold text-emerald-800">{lookupResult.status}</span>
                  </p>
                  <p className="text-[11px] text-slate-500">Valid until: {lookupResult.expires_at}</p>
                </>
              )}
            </div>
          )}

          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-950 space-y-1">
            <p className="font-extrabold flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" /> PCN Regulation 24 Notice
            </p>
            <p>
              Controlled Medicines &amp; Dangerous Drugs cannot be ordered online. Present your original physical prescription at{' '}
              <strong>8/9 Sokoto Road, Samaru, Zaria</strong>.
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}