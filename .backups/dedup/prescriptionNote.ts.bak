export interface PrescriptionRecord {
  rx_code?: string | null;
  patient_name?: string | null;
  patient_phone?: string | null;
  prescriber_name?: string | null;
  prescriber_reg?: string | null;
  facility_name?: string | null;
  attachment_url?: string | null;
  ndpa_consent?: boolean | null;
  created_at?: string | null;
}

export interface ProductItem {
  id?: string | number | null;
  name: string;
  generic_name?: string | null;
  strength?: string | null;
  requires_prescription?: boolean | null;
  is_controlled?: boolean | null;
  cold_chain_required?: boolean | null;
  batch_number?: string | null;
  expiry_date?: string | null;
  counselling_notes?: string | null;
  quantity?: number | null;
}

export interface BuildPrescriptionNoteInput {
  prescription: PrescriptionRecord;
  products: ProductItem[];
  pharmacyLabel?: string;
}

function formatExpiryWarning(expiryDate?: string | null): string | null {
  if (!expiryDate) return null;
  const parsed = new Date(expiryDate);
  if (Number.isNaN(parsed.getTime())) {
    return `Expiry: ${expiryDate}`;
  }

  const daysLeft = Math.ceil((parsed.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  const formattedDate = parsed.toISOString().slice(0, 10);

  if (daysLeft <= 0) {
    return `EXPIRED (${formattedDate}) - DO NOT DISPENSE`;
  }
  if (daysLeft <= 90) {
    return `Short-dated: ${formattedDate} (${daysLeft} days left)`;
  }
  return `Expiry: ${formattedDate}`;
}

export function buildPrescriptionNote({
  prescription,
  products,
  pharmacyLabel = 'Rukayyah Pharmacy (8/9 Sokoto Road, Samaru, Zaria)',
}: BuildPrescriptionNoteInput): string {
  const rxCode = prescription.rx_code?.trim() || 'PENDING-RX';
  const patient = prescription.patient_name?.trim() || 'Unspecified Patient';
  const phone = prescription.patient_phone?.trim() || 'No phone provided';
  const prescriber = prescription.prescriber_name?.trim() || 'Unspecified Prescriber';
  const facility = prescription.facility_name?.trim() || 'Unspecified Facility';
  const consentStatus = prescription.ndpa_consent ? 'Confirmed (NDPA 2023)' : 'MISSING / UNCONFIRMED';
  const attachmentStatus = prescription.attachment_url?.trim()
    ? `Attached (${prescription.attachment_url.trim()})`
    : 'No attachment link recorded';

  const alerts: string[] = [];
  if (!prescription.ndpa_consent) {
    alerts.push('NDPA 2023 consent is not marked true.');
  }
  if (!prescription.attachment_url?.trim()) {
    alerts.push('Prescription document reference is missing; verify physical/uploaded copy.');
  }
  if (products.some((p) => Boolean(p.is_controlled))) {
    alerts.push('Contains controlled medicine(s): enforce in-store dispensing & PCN register checks.');
  }
  if (products.some((p) => Boolean(p.cold_chain_required))) {
    alerts.push('Contains cold-chain item(s): maintain 2°C-8°C and pack in insulated cold-chain carrier.');
  }

  const medicineLines =
    products.length > 0
      ? products.map((item) => {
          const titleParts = [item.name];
          if (item.strength) titleParts.push(item.strength);
          if (item.generic_name) titleParts.push(`[${item.generic_name}]`);

          const meta: string[] = [];
          if (typeof item.quantity === 'number') meta.push(`Qty: ${item.quantity}`);
          if (item.requires_prescription) meta.push('RX Required');
          if (item.is_controlled) meta.push('Controlled');
          if (item.cold_chain_required) meta.push('Cold-Chain 2°C-8°C');
          if (item.batch_number) meta.push(`Batch: ${item.batch_number}`);

          const expiryNote = formatExpiryWarning(item.expiry_date);
          if (expiryNote) meta.push(expiryNote);

          const counselling = item.counselling_notes?.trim()
            ? `\n     Counselling: ${item.counselling_notes.trim()}`
            : '';

          return `- ${titleParts.join(' ')}${meta.length ? ` (${meta.join(' | ')})` : ''}${counselling}`;
        })
      : ['- No matched product rows attached yet; confirm prescribed item(s) against uploaded prescription.'];

  const lines: string[] = [
    `DRAFT PHARMACIST NOTE — ${pharmacyLabel}`,
    `RX Ref: ${rxCode} | Patient: ${patient} (${phone})`,
    `Prescriber: ${prescriber}${prescription.prescriber_reg ? ` [Reg: ${prescription.prescriber_reg}]` : ''} | Facility: ${facility}`,
    `Attachment: ${attachmentStatus} | Consent: ${consentStatus}`,
    '',
    'Prescribed / Matched Items:',
    ...medicineLines,
  ];

  if (alerts.length > 0) {
    lines.push('', 'Clinical & Compliance Flags:', ...alerts.map((a) => `- ${a}`));
  }

  lines.push(
    '',
    'Pharmacist Sign-Off: Pending clinical verification against attached prescription prior to dispensing.'
  );

  return lines.join('\n');
}
