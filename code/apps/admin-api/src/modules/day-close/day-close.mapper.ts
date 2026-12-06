import { type DayClose, Denominations, DifferenceReason } from '@vp/admin-contracts';

import type { StoredClose } from './day-close.repository';

/** The chips (API) and the labels `finance.day_closes` keeps (its CHECK constraint). */
const REASON_LABELS: Readonly<Record<DifferenceReason, string>> = {
  wrong_change: 'Wrong change given',
  petty_expense: 'Petty expense',
  counting_error: 'Counting error',
  other: 'Other',
};

export const reasonLabel = (reason: DifferenceReason | undefined): string | null =>
  reason === undefined ? null : REASON_LABELS[reason];

export function reasonOf(label: string | null): DifferenceReason | null {
  if (label === null) return null;
  const found = Object.entries(REASON_LABELS).find(([, text]) => text === label);
  return found === undefined ? null : DifferenceReason.parse(found[0]);
}

/** Notes and coins in rupees, for the counted total. */
export const DENOMINATION_RUPEES = [500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

/** Σ denomination × count × 100. */
export const countedPaise = (counts: Denominations): number =>
  DENOMINATION_RUPEES.reduce((sum, rupees) => sum + rupees * counts[`${rupees}`] * 100, 0);

export function toDayClose(row: StoredClose): DayClose {
  return {
    openingFloatPaise: row.opening_float_paise,
    expectedCashPaise: row.expected_cash_paise,
    countedCashPaise: row.counted_cash_paise,
    denominations: Denominations.parse(row.denominations),
    differencePaise: row.difference_paise,
    differenceReason: reasonOf(row.difference_reason),
    upiTotalPaise: row.upi_total_paise,
    approvedBy: { id: row.approved_by_user_id, name: row.approved_by_name },
    approvedAt: row.approved_at.toISOString(),
    reopenedBy:
      row.reopened_by_user_id === null || row.reopened_by_name === null
        ? null
        : { id: row.reopened_by_user_id, name: row.reopened_by_name },
    reopenedAt: row.reopened_at === null ? null : row.reopened_at.toISOString(),
    reopenReason: row.reopen_reason,
  };
}
