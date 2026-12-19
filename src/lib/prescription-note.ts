export type OrderItemForNote = {
  brandName: string;
  strength?: string | null;
  quantity: number;
  defaultDosageNote?: string | null;
  counselingNote?: string | null;
  requiresColdChain?: boolean | null;
};

export function buildPrescriptionNote(
  orderId: string,
  items: OrderItemForNote[]
): { note: string; coldChainRequired: boolean } {
  const coldChainRequired = items.some((item) => Boolean(item.requiresColdChain));

  const itemLines = items.map((item) => {
    const strengthPart = item.strength ? ` (${item.strength})` : '';
    const dosagePart = item.defaultDosageNote ? ` — ${item.defaultDosageNote}` : '';
    const coldPart = item.requiresColdChain ? ' [COLD-CHAIN]' : '';
    const counselingPart = item.counselingNote ? ` | Advice: ${item.counselingNote}` : '';
    return `- ${item.brandName}${strengthPart} x${item.quantity}${coldPart}${dosagePart}${counselingPart}`;
  });

  const header = coldChainRequired
    ? `Order ${orderId} | COLD-CHAIN REQUIRED (keep chilled until rider handoff):`
    : `Order ${orderId} | Standard dispensing guidance:`;

  const note = [
    header,
    ...itemLines,
    'Pharmacist check: Verify patient dosage, allergies/interactions, and label clarity before rider dispatch.',
  ].join('\n');

  return { note, coldChainRequired };
}
