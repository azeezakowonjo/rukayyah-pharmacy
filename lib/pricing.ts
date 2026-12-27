export const PHARMACY_MARKUP_RATE = 0.3;

export function applyMarkup(costPrice: number, rate = PHARMACY_MARKUP_RATE): number {
  const cost = Number(costPrice);
  if (!Number.isFinite(cost) || cost <= 0) return 0;
  return Math.round(cost * (1 + rate) * 100) / 100;
}

export function resolveRetailPrice(row: Record<string, unknown>): number {
  const explicit = Number(
    row.retail_price ?? row.unit_price ?? row.selling_price ?? row.price ?? 0
  );
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const cost = Number(row.cost_price ?? row.unit_cost_price ?? 0);
  return applyMarkup(cost);
}
