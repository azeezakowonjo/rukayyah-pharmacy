export interface DosageScheduleItem {
  id?: string;
  order_id: string;
  medication_name: string;
  dosage_instruction: string;
  times_per_day: number;
  duration_days: number;
  next_reminder_at?: string | null;
}

export function formatDosageSummary(item: DosageScheduleItem): string {
  return `${item.medication_name}: ${item.dosage_instruction} (${item.times_per_day}× daily for ${item.duration_days} days)`;
}
