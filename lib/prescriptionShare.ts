export interface ShareablePrescription {
rx_code: string;
patient_name: string;
patient_phone?: string | null;
status: string;
dispensed_order_ref?: string | null;
}

export function normalizeNigerianWhatsAppPhone(phone?: string | null): string {
const digits = (phone || '').replace(/\D/g, '');
if (!digits) return '';
if (digits.startsWith('234')) return digits;
if (digits.startsWith('0')) return `234${digits.slice(1)}`;
if (digits.length === 10) return `234${digits}`;
return digits;
}

export function buildPrescriptionWhatsAppUrl(rx: ShareablePrescription): string {
const normalizedStatus = (rx.status || 'PENDING_REVIEW').trim().toUpperCase();
const lines = [
'Rukayyah Pharmacy (Rukayyah Pharmaceutical Ltd)',
'8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria',
`RX Code: ${rx.rx_code}`,
`Patient: ${rx.patient_name}`,
`Current Status: ${normalizedStatus}`,
];
if (rx.dispensed_order_ref) {
lines.push(`Dispensed Order: ${rx.dispensed_order_ref}`);
}
const phoneParam = normalizeNigerianWhatsAppPhone(rx.patient_phone);
const query = new URLSearchParams({ text: lines.join('\n') });
return phoneParam
? `https://wa.me/${phoneParam}?${query.toString()}`
: `https://wa.me/?${query.toString()}`;
}

