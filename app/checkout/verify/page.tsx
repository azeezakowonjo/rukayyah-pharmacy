'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

type VerifyState =
  | { phase: 'idle' }
  | { phase: 'verifying' }
  | { phase: 'paid'; orderRef?: string; totalAmount?: number }
  | { phase: 'failed'; message: string };

function VerifyContent() {
  const searchParams = useSearchParams();
  const reference = (searchParams.get('reference') || searchParams.get('trxref') || '').trim();
  const [state, setState] = useState<VerifyState>({ phase: 'idle' });
  useEffect(() => { if (state.phase === 'paid' && typeof window !== 'undefined') { window.localStorage.removeItem('rukayyah_cart_snapshot_v1'); } }, [state.phase]);

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;
    setState({ phase: 'verifying' });

    fetch(`/api/paystack/verify?reference=${encodeURIComponent(reference)}`, { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json?.ok) {
          setState({
            phase: 'failed',
            message: json?.error || `Verification failed (${res.status}).`,
          });
          return;
        }
        setState({
          phase: 'paid',
          orderRef: json?.order?.order_ref,
          totalAmount: json?.order?.total_amount,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setState({
          phase: 'failed',
          message: err instanceof Error ? err.message : 'Network error verifying payment.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [reference]);

  return (
    <main className="max-w-xl mx-auto p-8 space-y-4">
      <h1 className="text-2xl font-bold">Rukayyah Pharmacy — Checkout Verification</h1>
      {!reference && (
        <p className="text-base text-amber-800">No payment reference was found in the URL.</p>
      )}
      {reference && state.phase === 'verifying' && (
        <p className="text-base">Verifying payment for reference: <code>{reference}</code>...</p>
      )}
      {reference && state.phase === 'paid' && (
        <div className="p-4 rounded border border-emerald-300 bg-emerald-50 space-y-1">
          <p className="font-semibold text-emerald-900">Payment verified (PAID)</p>
          <p className="text-sm">Reference: <code>{reference}</code></p>
          {state.orderRef && <p className="text-sm">Order Ref: <code>{state.orderRef}</code></p>}
        </div>
      )}
      {reference && state.phase === 'failed' && (
        <div className="p-4 rounded border border-red-300 bg-red-50 space-y-1">
          <p className="font-semibold text-red-900">Verification did not complete</p>
          <p className="text-sm">{state.message}</p>
        </div>
      )}
      <p className="text-sm text-gray-600">
        8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria
      </p>
      <Link href="/" className="inline-block underline">
        Return to Pharmacy Storefront
      </Link>
    </main>
  );
}

export default function CheckoutVerifyPage() {
  return (
    <Suspense fallback={<div className="p-8">Loading verification...</div>}>
      <VerifyContent />
    </Suspense>
  );
}


