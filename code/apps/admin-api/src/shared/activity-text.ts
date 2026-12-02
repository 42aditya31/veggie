import { formatInr, formatPayMonth } from '@vp/domain';

/**
 * Every activity-feed sentence the Admin Backend stores, in one place (04 §C.0.1 "Events"). The
 * texts are the design's [Confirmed] copy; the feed shows them as written.
 */
export const activityText = {
  employeeAdded: (name: string) => `${name} added to staff`,
  employeeUpdated: (name: string) => `${name} updated`,
  cashierCreated: (name: string) => `Cashier ${name} created`,
  cashierUpdated: (cashierCode: string) => `Cashier ${cashierCode} updated`,
  /** "Bonus …" is [Decision]: the prototype wrote "Salary" for bonuses (A19). */
  paid: (kind: 'salary' | 'advance' | 'bonus', amountPaise: number, name: string) =>
    `${PAYMENT_LABELS[kind]} ${formatInr(amountPaise)} paid · ${name}`,
  emiChanged: (name: string) => `Advance deduction changed · ${name}`,
  payMonthOpened: (month: string) => `Pay month ${formatPayMonth(month)} opened`,
  expenseAdded: (amountPaise: number, category: string) =>
    `Expense ${formatInr(amountPaise)} · ${category}`,
  expenseUpdated: (code: string) => `Expense ${code} updated`,
  expenseDeleted: (code: string) => `Expense ${code} deleted`,
  budgetsUpdated: () => 'Expense budgets updated',
} as const;

const PAYMENT_LABELS = { salary: 'Salary', advance: 'Advance', bonus: 'Bonus' } as const;

/** `platform.app_events.activity_type` (14 §4.1): which bell filter a line belongs to. */
export type ActivityType = 'price' | 'stock' | 'sale' | 'edit' | 'pos' | 'staff' | 'expense';
