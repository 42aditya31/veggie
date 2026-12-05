import type { EmployeeRow } from '@vp/admin-contracts';
import { formatDate, formatInr } from '@vp/domain';

/** The month after `latest` (`YYYY-MM-01`), or the current calendar month when none (03 C.13). */
export function nextPayMonth(latest: string | null, today: string): string {
  if (latest === null) return `${today.slice(0, 7)}-01`;
  const year = Number(latest.slice(0, 4));
  const month = Number(latest.slice(5, 7));
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return `${String(nextYear)}-${String(nextMonth).padStart(2, '0')}-01`;
}

/**
 * Tenure under "Joined" (03 C.13): calendar months against today's business date — "new this
 * month", "{n} mo", "{y} yr {m} mo".
 */
export function tenureLabel(joinedOn: string, today: string): string {
  const months =
    (Number(today.slice(0, 4)) - Number(joinedOn.slice(0, 4))) * 12 +
    (Number(today.slice(5, 7)) - Number(joinedOn.slice(5, 7)));
  if (months <= 0) return 'new this month';
  if (months < 12) return `${String(months)} mo`;
  return `${String(Math.floor(months / 12))} yr ${String(months % 12)} mo`;
}

/**
 * The line under the pay status chip (03 C.13): Partial "₹{left} left" (none without the amount),
 * Pending "due {date}" / "overdue since {date}" after the due date, Paid "on {date}".
 */
export function paySub(
  pay: EmployeeRow['pay'],
  dueOn: string | null,
  today: string,
): string | null {
  switch (pay.status) {
    case 'partial':
      return pay.leftPaise === undefined ? null : `${formatInr(pay.leftPaise)} left`;
    case 'pending':
      if (dueOn === null) return null;
      return today > dueOn ? `overdue since ${formatDate(dueOn)}` : `due ${formatDate(dueOn)}`;
    case 'paid':
      return pay.lastSalaryPaidOn === null ? null : `on ${formatDate(pay.lastSalaryPaidOn)}`;
    case 'inactive':
      return null;
  }
}

/** "Paid" / "Partial" / "Pending" / "Inactive" and their chip tones. */
export const PAY_STATUS = {
  paid: { label: 'Paid', tone: 'success' },
  partial: { label: 'Partial', tone: 'amber' },
  pending: { label: 'Pending', tone: 'danger' },
  inactive: { label: 'Inactive', tone: 'neutral' },
} as const;

/** The backend opens only a month that has started (04 #49): `month` ≤ this month. */
export function canOpenMonth(month: string, today: string): boolean {
  return month <= `${today.slice(0, 7)}-01`;
}

/** "Advance outstanding" sub (03 C.13): the deduction, "no deduction set", or nothing to recover. */
export function advanceTileSub(
  balancePaise: number | undefined,
  emiPaise: number | undefined,
): string | undefined {
  if (balancePaise === undefined || emiPaise === undefined) return undefined;
  if (balancePaise <= 0) return 'nothing to recover';
  return emiPaise > 0 ? `${formatInr(emiPaise)} / month from salary` : 'no deduction set';
}
