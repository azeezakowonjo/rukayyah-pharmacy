import { supabase } from './supabase';
import { uploadPrescriptionFile } from './upload-prescription';
import {
  triggerPrescriptionNoteOnOrderReady,
  type RawOrderItemInput,
} from './trigger-order-ready-note';

export async function attachPrescriptionAndTriggerNote(params: {
  prescriptionId: string;
  orderId: string;
  file: File;
  items: RawOrderItemInput[];
}) {
  const { prescriptionId, orderId, file, items } = params;

  const { fileUrl, filePath } = await uploadPrescriptionFile(orderId, file);

  const { error: updateError } = await supabase
    .from('prescriptions')
    .update({ file_url: fileUrl })
    .eq('id', prescriptionId);

  if (updateError) {
    throw new Error(`Failed to update prescriptions.file_url: ${updateError.message}`);
  }

  const noteRecord = await triggerPrescriptionNoteOnOrderReady(orderId, items);

  return { filePath, fileUrl, noteRecord };
}
