import { supabase } from './supabase';
import { type OrderItemForNote } from './prescription-note';
import { savePrescriptionNoteForReadyOrder } from './save-order-prescription-note';

export type RawOrderItemInput = {
  medicineId?: string | null;
  brandName: string;
  strength?: string | null;
  quantity: number;
  defaultDosageNote?: string | null;
  counselingNote?: string | null;
  requiresColdChain?: boolean | null;
};

export async function triggerPrescriptionNoteOnOrderReady(
  orderId: string,
  items: RawOrderItemInput[]
) {
  const medicineIds = items
    .map((i) => i.medicineId)
    .filter((id): id is string => Boolean(id));

  let medicineMap = new Map<
    string,
    {
      default_dosage_note?: string | null;
      counseling_note?: string | null;
      requires_cold_chain?: boolean | null;
      strength?: string | null;
      brand_name?: string | null;
    }
  >();

  if (medicineIds.length > 0) {
    const { data: meds, error } = await supabase
      .from('medicines')
      .select('id, brand_name, strength, default_dosage_note, counseling_note, requires_cold_chain')
      .in('id', medicineIds);

    if (!error && meds) {
      medicineMap = new Map(meds.map((m) => [String(m.id), m]));
    }
  }

  const enrichedItems: OrderItemForNote[] = items.map((item) => {
    const med = item.medicineId ? medicineMap.get(String(item.medicineId)) : undefined;
    return {
      brandName: med?.brand_name || item.brandName,
      strength: item.strength ?? med?.strength ?? null,
      quantity: item.quantity,
      defaultDosageNote: item.defaultDosageNote ?? med?.default_dosage_note ?? null,
      counselingNote: item.counselingNote ?? med?.counseling_note ?? null,
      requiresColdChain:
        typeof item.requiresColdChain === 'boolean'
          ? item.requiresColdChain
          : Boolean(med?.requires_cold_chain),
    };
  });

  return savePrescriptionNoteForReadyOrder(orderId, enrichedItems);
}
