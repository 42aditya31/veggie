import { WastageReason } from '@vp/admin-contracts';

/** The reason chips (API) and the labels `inventory.wastage_entries` keeps (its CHECK constraint). */
export const WASTAGE_REASON_LABELS = {
  spoiled: 'Spoiled',
  damaged: 'Damaged',
  free_sample: 'Free sample',
  count_correction: 'Count correction',
  self_use: 'Self use',
} as const satisfies Record<WastageReason, string>;

const BY_LABEL = new Map<string, WastageReason>(
  Object.entries(WASTAGE_REASON_LABELS).map(([code, label]) => [label, WastageReason.parse(code)]),
);

/** A stored label as the API's reason. */
export const wastageReasonOf = (label: string): WastageReason =>
  WastageReason.parse(BY_LABEL.get(label));
