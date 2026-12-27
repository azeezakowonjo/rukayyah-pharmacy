import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getAuthContext, requireRoles } from '@/lib/authz';
import { applyMarkup } from '@/lib/pricing';

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (auth instanceof NextResponse) return auth;
  const denied = requireRoles(auth, ['MANAGER'], 'Forbidden: MANAGER role required.');
  if (denied) return denied;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: 'Supabase service credentials missing.' }, { status: 500 });
  }

  const body = await req.json().catch(() => null);
  const rows = Array.isArray(body?.items) ? body.items : body ? [body] : [];
  if (!rows.length) {
    return NextResponse.json({ error: 'Provide an item or items array.' }, { status: 400 });
  }

  const normalized = rows.map((raw: Record<string, unknown>) => {
    const sku = String(raw.sku ?? '').trim().toUpperCase();
    const name = String(raw.name ?? '').trim();
    const costPrice = Number(raw.cost_price ?? raw.unit_cost_price ?? 0);
    const explicitRetail = Number(raw.retail_price ?? raw.unit_price ?? raw.price ?? 0);
    const retailPrice = explicitRetail > 0 ? explicitRetail : applyMarkup(costPrice);
    const stockQty = Math.max(0, Math.trunc(Number(raw.stock_qty ?? raw.quantity ?? 0)));
    const coldChainFee = Math.max(0, Number(raw.cold_chain_fee ?? 0));
    const requiresRx = Boolean(raw.requires_rx ?? false);
    const expiryDate = raw.expiry_date ? String(raw.expiry_date).trim() : null;

    if (!sku || !name) {
      throw new Error('Each inventory item requires sku and name.');
    }

    return {
      sku,
      name,
      cost_price: costPrice,
      retail_price: retailPrice,
      unit_price: retailPrice,
      stock_qty: stockQty,
      cold_chain_fee: coldChainFee,
      cold_chain_required: coldChainFee > 0,
      requires_rx: requiresRx,
      expiry_date: expiryDate,
    };
  });

  const adminDb = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await adminDb
    .from('inventory')
    .upsert(normalized, { onConflict: 'sku' })
    .select();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, count: data?.length ?? 0, items: data ?? [] });
}
