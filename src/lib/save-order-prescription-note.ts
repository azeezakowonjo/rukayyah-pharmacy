import { supabase } from './supabase';
import { buildPrescriptionNote, type OrderItemForNote } from './prescription-note';

export async function savePrescriptionNoteForReadyOrder(
  orderId: string,
  items: OrderItemForNote[]
) {
  const { note, coldChainRequired } = buildPrescriptionNote(orderId, items);

  const { data, error } = await supabase
    .from('order_prescription_notes')
    .upsert(
      {
        order_id: orderId,
        generated_note: note,
        cold_chain_required: coldChainRequired,
        status: 'pending_review',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'order_id' }
    )
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to save prescription note: ${error.message}`);
  }

  return data;
}
