'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

function VerifyContent() {
  const searchParams = useSearchParams();
  const reference = searchParams.get('reference') || searchParams.get('trxref');

  return (
    <main className="max-w-xl mx-auto p-8 space-y-4">
      <h1 className="text-2xl font-bold">Rukayyah Pharmacy — Checkout Verification</h1>
      <p className="text-base">
        {reference
          ? `Payment completed for reference: ${reference}`
          : 'No payment reference was found in the URL.'}
      </p>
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
