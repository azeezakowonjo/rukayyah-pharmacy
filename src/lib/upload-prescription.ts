import { supabase } from './supabase';

export async function uploadPrescriptionFile(orderOrRxId: string, file: File) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `${orderOrRxId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from('prescriptions')
    .upload(filePath, file, { upsert: false });

  if (uploadError) {
    throw new Error(`Prescription upload failed: ${uploadError.message}`);
  }

  const { data } = supabase.storage
    .from('prescriptions')
    .getPublicUrl(filePath);

  return { filePath, fileUrl: data.publicUrl };
}
