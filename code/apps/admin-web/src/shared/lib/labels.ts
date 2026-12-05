import type { WastageReason } from '@vp/admin-contracts';

/** Wire enum → exact UI labels (03 B.4 "labels.ts", 13 §3). */
const WASTAGE_REASONS: Record<WastageReason, string> = {
  spoiled: 'Spoiled',
  damaged: 'Damaged',
  free_sample: 'Free sample',
  count_correction: 'Count correction',
  self_use: 'Self use',
};

export function wastageReasonLabel(reason: WastageReason): string {
  return WASTAGE_REASONS[reason];
}

const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});

/** Shop clock time of an instant: "3:42 PM" (03 C.8 log). */
export function formatClock(instant: string | Date): string {
  return clock.format(typeof instant === 'string' ? new Date(instant) : instant);
}
