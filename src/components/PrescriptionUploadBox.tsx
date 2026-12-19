'use client';

import { useState } from 'react';
import { attachPrescriptionAndTriggerNote } from '@/src/lib/attach-prescription-and-note';

export function PrescriptionUploadBox() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [status, setStatus] = useState('');

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;

    setStatus('Uploading...');
    try {
      await attachPrescriptionAndTriggerNote({
        prescriptionId: '3af9418e-0751-459f-ab6c-2500925bd339',
        orderId: 'ORD-4854',
        file: selectedFile,
        items: [
          {
            brandName: 'Emzor Paracetamol',
            strength: '500mg',
            quantity: 2,
            defaultDosageNote: '1-2 tablets every 6 hours as needed',
            requiresColdChain: false,
          },
        ],
      });
      setStatus('Uploaded and note queued for pharmacist review.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Upload failed.');
    }
  }

  return (
    <form onSubmit={handleUpload}>
      <input
        type="file"
        accept="image/*,application/pdf"
        onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
      />
      <button type="submit">Upload & Generate Note</button>
      {status && <p>{status}</p>}
    </form>
  );
}
