import { formatInr, formatPayMonth, formatQtyNumber } from '@vp/domain';

/**
 * Every activity-feed sentence the Admin Backend stores, in one place (04 §C.0.1 "Events"). The
 * texts are the design's [Confirmed] copy; the feed shows them as written.
 */
export const activityText = {
  employeeAdded: (name: string) => `${name} added to staff`,
  employeeUpdated: (name: string) => `${name} updated`,
  cashierCreated: (name: string) => `Cashier ${name} created`,
  cashierUpdated: (cashierCode: string) => `Cashier ${cashierCode} updated`,
  terminalAdded: (name: string) => `Terminal ${name} added`,
  terminalUpdated: (name: string) => `${name} updated`,
  cashierSignedOut: (shortName: string, terminalName: string) =>
    `${shortName} signed out of ${terminalName} by admin`,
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
  /** "{name} added" / "removed" are [Decision]; "updated" and the margins line are [Confirmed]. */
  productAdded: (name: string) => `${name} added`,
  productUpdated: (name: string) => `${name} updated`,
  productRemoved: (name: string) => `${name} removed`,
  /** Quantities as plain numbers in the product's unit ("Stock added: Tomato +5"). */
  stockAdded: (name: string, qtyMilli: number) =>
    `Stock added: ${name} +${formatQtyNumber(qtyMilli)}`,
  wastageRecorded: (name: string, qtyMilli: number, reason: string) =>
    `Wastage: ${name} ${formatQtyNumber(qtyMilli)} · ${reason}`,
  stockCounted: (name: string) => `${name} counted & corrected`,
  udhaarReceived: (amountPaise: number) => `Udhaar payment ${formatInr(amountPaise)} received`,
  dailyCostsEntered: (count: number) =>
    `Today's cost entered for ${String(count)} ${count === 1 ? 'item' : 'items'} · prices updated`,
  marginsUpdated: (count: number) =>
    `Margins updated for ${String(count)} ${count === 1 ? 'product' : 'products'}`,
} as const;

const PAYMENT_LABELS = { salary: 'Salary', advance: 'Advance', bonus: 'Bonus' } as const;

/** `platform.app_events.activity_type` (14 §4.1): which bell filter a line belongs to. */
export type ActivityType = 'price' | 'stock' | 'sale' | 'edit' | 'pos' | 'staff' | 'expense';
