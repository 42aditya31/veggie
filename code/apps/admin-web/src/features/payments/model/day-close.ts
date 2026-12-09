import type {
  DayClose,
  DayCloseResponse,
  Denominations,
  DifferenceReason,
  PaymentsSummaryResponse,
} from '@vp/admin-contracts';
import { formatDate, formatInr } from '@vp/domain';

import type { StatTone } from '@/shared/ui';

/** The drawer rows, top to bottom: notes ₹500…₹10, coins ₹5…₹1 [Confirmed]. */
export const DENOMINATIONS = [
  { key: '500', rupees: 500, kind: 'note' },
  { key: '200', rupees: 200, kind: 'note' },
  { key: '100', rupees: 100, kind: 'note' },
  { key: '50', rupees: 50, kind: 'note' },
  { key: '20', rupees: 20, kind: 'note' },
  { key: '10', rupees: 10, kind: 'note' },
  { key: '5', rupees: 5, kind: 'coin' },
  { key: '2', rupees: 2, kind: 'coin' },
  { key: '1', rupees: 1, kind: 'coin' },
] as const satisfies readonly { key: keyof Denominations; rupees: number; kind: string }[];

/** Initial counts are 0 [Decision: the prototype's sample counts are not data]. */
export const EMPTY_COUNTS: Denominations = {
  '500': 0,
  '200': 0,
  '100': 0,
  '50': 0,
  '20': 0,
  '10': 0,
  '5': 0,
  '2': 0,
  '1': 0,
};

const MAX_COUNT = 100_000;

/** Typed count → `max(0, v|0)` [Confirmed], capped at the contract's maximum. */
export function parseCount(text: string): number {
  const n = Math.trunc(Number(text));
  return Number.isFinite(n) ? Math.min(MAX_COUNT, Math.max(0, n)) : 0;
}

/** "Notes ₹X · Coins ₹Y" and "Counted cash" (a display of the count; the server works it out). */
export function countTotals(c: Denominations): {
  notesPaise: number;
  coinsPaise: number;
  countedPaise: number;
} {
  let notesPaise = 0;
  let coinsPaise = 0;
  for (const d of DENOMINATIONS) {
    const paise = c[d.key] * d.rupees * 100;
    if (d.kind === 'note') notesPaise += paise;
    else coinsPaise += paise;
  }
  return { notesPaise, coinsPaise, countedPaise: notesPaise + coinsPaise };
}

/** The difference banner [Confirmed copy]. */
export function differenceBanner(
  countedPaise: number,
  expectedPaise: number,
): { tone: 'success' | 'amber' | 'info'; text: string } {
  const diff = countedPaise - expectedPaise;
  if (diff === 0) return { tone: 'success', text: 'Perfect close · counted matches expected' };
  return diff < 0
    ? { tone: 'amber', text: `Short ${formatInr(-diff)}` }
    : { tone: 'info', text: `Excess ${formatInr(diff)}` };
}

/** "Approve day close" is enabled when nothing is off, or a reason is chosen (E18). */
export function canApprove(differencePaise: number, reason: DifferenceReason | null): boolean {
  return differencePaise === 0 || reason !== null;
}

const REASONS: Record<DifferenceReason, string> = {
  wrong_change: 'Wrong change given',
  petty_expense: 'Petty expense',
  counting_error: 'Counting error',
  other: 'Other',
};

export const REASON_OPTIONS = (Object.keys(REASONS) as DifferenceReason[]).map((value) => ({
  value,
  label: REASONS[value],
}));

export function reasonLabel(r: DifferenceReason): string {
  return REASONS[r];
}

/** "How it's worked out" [Decision labels], from the server's live figures. */
export function expectedRows(
  e: DayCloseResponse['expected'],
  floatPaise: number,
): { label: string; value: string }[] {
  return [
    { label: 'Opening float', value: formatInr(floatPaise) },
    { label: 'Cash sales', value: formatInr(e.cashSalesPaise) },
    { label: 'Cash collected on bill edits', value: formatInr(e.cashCollectsPaise) },
    { label: 'Udhaar received in cash', value: formatInr(e.udhaarCashReceiptsPaise) },
    { label: 'Refunds in cash', value: `−${formatInr(e.cashRefundsPaise)}` },
  ];
}

/** The day-closed banner [Confirmed format, real approver]. */
export function closedBanner(
  c: DayClose,
  date: string,
): { perfect: boolean; title: string; sub: string } {
  const perfect = c.differencePaise === 0;
  let sub = `Expected ${formatInr(c.expectedCashPaise)} · counted ${formatInr(c.countedCashPaise)}`;
  if (!perfect) {
    const kind = c.differencePaise < 0 ? 'short' : 'excess';
    const reason = c.differenceReason === null ? '' : ` (${reasonLabel(c.differenceReason)})`;
    sub += ` · ${kind} ${formatInr(Math.abs(c.differencePaise))}${reason}`;
  }
  sub += ` · approved by ${c.approvedBy.name}`;
  return {
    perfect,
    title: `${perfect ? 'Perfect close' : 'Day closed'} · ${formatDate(date)}`,
    sub,
  };
}

/** The four KPI cards (#34) [Confirmed labels]. */
export function paymentKpis(
  s: PaymentsSummaryResponse,
): { label: string; value: string; sub: string; tone: StatTone }[] {
  return [
    {
      label: 'Cash',
      value: formatInr(s.cashPaise),
      sub: 'counter sales + udhaar received',
      tone: 'default',
    },
    { label: 'UPI', value: formatInr(s.upiPaise), sub: s.upiId, tone: 'default' },
    {
      label: 'Total collected',
      value: formatInr(s.totalCollectedPaise),
      sub: 'cash + UPI today',
      tone: 'default',
    },
    {
      label: 'Udhaar given',
      value: formatInr(s.udhaarGivenPaise),
      sub: 'added to credit book today',
      tone: s.udhaarGivenPaise > 0 ? 'amber' : 'default',
    },
  ];
}
