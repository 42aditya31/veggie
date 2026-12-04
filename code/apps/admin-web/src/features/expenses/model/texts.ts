import type { ExpensesOverviewResponse, RunningAdvancesResponse } from '@vp/admin-contracts';
import { formatDate, formatInr, formatPayMonth } from '@vp/domain';

type Kpis = ExpensesOverviewResponse['kpis'];
type BudgetRow = ExpensesOverviewResponse['budget']['rows'][number];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `YYYY-MM` → "Nov 2026". */
export const monthLabel = (month: string): string => formatPayMonth(`${month}-01`);

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/**
 * "Spent" sub (03 C.14 [Confirmed format]): "▲ 3% vs Oct 1–17 · 16 payments" against days 1…D of
 * the month before; "{n} payments" without a base.
 */
export function spentSub(
  kpis: Pick<Kpis, 'deltaPct' | 'payments'>,
  month: string,
  today: string,
): string {
  const payments = `${String(kpis.payments)} payments`;
  if (kpis.deltaPct === null) return payments;
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const previous = MONTHS[(m + 10) % 12] ?? '';
  const arrow = kpis.deltaPct < 0 ? '▼' : '▲';
  // Days 1…D: D is today's day in the current month, the whole month otherwise, clamped to the
  // previous month's length (as the server compares, 04 #55).
  const daysIn = (y: number, monthNo: number) => new Date(Date.UTC(y, monthNo, 0)).getUTCDate();
  const current = month === today.slice(0, 7);
  const day = Math.min(
    current ? Number(today.slice(8, 10)) : daysIn(year, m),
    m === 1 ? daysIn(year - 1, 12) : daysIn(year, m - 1),
  );
  return `${arrow} ${String(Math.abs(kpis.deltaPct))}% vs ${previous} 1–${String(day)} · ${payments}`;
}

/** "Bills to pay" sub: "{n} bill(s) · next due {date}" or "nothing due". */
export function billsSub(bills: Kpis['billsToPay']): string {
  if (bills.count === 0 || bills.nextDueOn === null) return 'nothing due';
  return `${plural(bills.count, 'bill', 'bills')} · next due ${formatDate(bills.nextDueOn)}`;
}

/** "Spending vs budget" sub. */
export function budgetSub(
  budget: Pick<
    ExpensesOverviewResponse['budget'],
    'spentInBudgetedPaise' | 'totalBudgetPaise' | 'usedPct'
  >,
): string {
  return `${formatInr(budget.spentInBudgetedPaise)} of ${formatInr(budget.totalBudgetPaise)} budget used · ${String(budget.usedPct)}%`;
}

/**
 * One budget row (03 C.14): status text, danger when over, bar = min(100, pct) when budgeted,
 * else the share of the month's spend.
 */
export function budgetRow(
  row: BudgetRow,
  monthSpentPaise: number,
): { text: string; danger: boolean; barPct: number } {
  const share = monthSpentPaise > 0 ? Math.round((row.spentPaise / monthSpentPaise) * 100) : 0;
  switch (row.status) {
    case 'recovered_from_salary':
      return { text: 'recovered from salary', danger: false, barPct: share };
    case 'no_budget':
      return { text: 'no budget', danger: false, barPct: share };
    case 'over':
      return {
        text: `${formatInr(row.overPaise ?? row.spentPaise - row.budgetPaise)} over ${formatInr(row.budgetPaise)}`,
        danger: true,
        barPct: 100,
      };
    case 'within': {
      const pct = row.pct ?? 0;
      return {
        text: `${String(pct)}% of ${formatInr(row.budgetPaise)}`,
        danger: false,
        barPct: Math.min(100, pct),
      };
    }
  }
}

/** Running advance line: "₹{emi} / month from salary · {n} left" or "no deduction set". */
export function advanceLine(a: { emiPaise: number; monthsLeft: number | null }): string {
  if (a.emiPaise <= 0 || a.monthsLeft === null) return 'no deduction set';
  return `${formatInr(a.emiPaise)} / month from salary · ${String(a.monthsLeft)} left`;
}

/** Under "Monthly deduction": "{n} months left" / "1 month left" / "no deduction". */
export function monthsLeftText(months: number | null): string {
  return months === null ? 'no deduction' : `${plural(months, 'month', 'months')} left`;
}

type NextDeduction = RunningAdvancesResponse['items'][number]['nextDeduction'];

/** "Next deduction" (03 C.14 [Confirmed]); the pay month as "Mon YYYY" (ruling). */
export function nextDeductionText(next: NextDeduction, payMonth: string | null): string {
  const month = payMonth === null ? '' : formatPayMonth(payMonth);
  const amount = formatInr(next.amountPaise ?? 0);
  switch (next.kind) {
    case 'booked':
      return `${amount} deducted from ${month} salary`;
    case 'planned':
      return `${amount} from ${month} salary`;
    case 'next_month':
      return 'From next month’s salary';
    case 'not_set':
      return 'Set a monthly deduction';
  }
}

export const MODE_LABEL = { cash: 'Cash', upi: 'UPI', bank: 'Bank', card: 'Card' } as const;
