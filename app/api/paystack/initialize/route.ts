import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getServiceClient() {
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
return null;
}
return createClient(url, key, { auth: { persistSession: false } });
}

export async function POST(req: Request) {
try {
const { email, amountNgn, orderId } = await req.json();

if (!email || !amountNgn || Number(amountNgn) <= 0) {
  return NextResponse.json(
    { error: 'Valid email and amountNgn are required' },
    { status: 400 }
  );
}

const reference = `RUK-${orderId || 'TEST'}-${Date.now()}`;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

const response = await fetch('https://api.paystack.co/transaction/initialize', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    email,
    amount: Math.round(Number(amountNgn) * 100),
    reference,
    callback_url: `${siteUrl}/checkout/verify`,
    metadata: {
      order_id: orderId || null,
      pharmacy: 'Rukayyah Pharmaceutical Ltd',
    },
  }),
});

const data = await response.json();

if (!response.ok || !data.status) {
  return NextResponse.json(
    { error: data.message || 'Paystack initialization failed' },
    { status: 400 }
  );
}

const finalReference = String(data?.data?.reference || reference);
if (orderId) {
  const supabase = getServiceClient();
  if (supabase) {
    const { error: updateErr } = await supabase
      .from('orders')
      .update({ payment_reference: finalReference })
      .eq('id', orderId);
    if (updateErr) {
      return NextResponse.json(
        { error: `Failed to save payment_reference: ${updateErr.message}` },
        { status: 500 }
      );
    }
  }
}

return NextResponse.json({
  authorization_url: data.data.authorization_url,
  access_code: data.data.access_code,
  reference: finalReference,
});
} catch {
return NextResponse.json(
  { error: 'Server error initializing payment' },
  { status: 500 }
);
}
}