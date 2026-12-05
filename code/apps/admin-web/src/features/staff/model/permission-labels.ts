import { formatInr } from '@vp/domain';

/** The back-office permission labels, in the matrix's order (03 C.16 [Decision]). */
const LABELS: readonly [string, string][] = [
  ['dashboard:view', 'See the dashboard'],
  ['finance:view_cost_profit', 'See cost & profit'],
  ['prices:enter_daily_cost', "Enter today's cost (changes prices)"],
  ['prices:toggle_availability', 'Mark loose items in stock or out'],
  ['products:edit_details', 'Edit product details'],
  ['products:edit_pricing', 'Change margins, add or delete products'],
  ['stock:adjust', 'Stock & wastage'],
  ['customers:view', 'See customers'],
  ['customers:receive_payment', 'Receive udhaar payments'],
  ['invoices:view', 'See bills'],
  ['invoices:reprint', 'Reprint bills'],
  ['day_close:approve', 'Approve day close'],
  ['day_close:reopen', 'Reopen a closed day'],
  ['reports:view', 'See reports'],
  ['employees:view', 'Employees & salary'],
  ['employees:manage', 'Add and edit employees'],
  ['payroll:pay', 'Pay salaries and bonuses'],
  ['advances:pay', 'Pay advances'],
  ['advances:change_emi', 'Change advance deductions'],
  ['expenses:view', 'See expenses'],
  ['expenses:write', 'Add and edit expenses'],
  ['expenses:export', 'Export expenses'],
  ['expenses:delete', 'Delete expenses'],
  ['budgets:edit', 'Edit budgets'],
  ['pos_admin:manage', 'Cashiers & POS terminals'],
  ['staff:manage', 'Staff & roles'],
  ['settings:edit', 'Change settings'],
];
const ORDER = new Map(LABELS.map(([key], i) => [key, i]));
const LABEL = new Map(LABELS);

export type Cell = 'yes' | 'no' | 'view' | 'pin';

export interface MatrixRow {
  key: string;
  label: string;
  owner: Cell;
  manager: Cell;
}

/**
 * Rows of the "Back office" table from the enforced map (#83), in the label order; a key without a
 * label shows as itself, never hidden. The Manager sees salaries masked: "view".
 */
export function matrixRows(
  permissions: readonly { key: string; owner: boolean; manager: boolean }[],
): MatrixRow[] {
  return [...permissions]
    .sort((a, b) => (ORDER.get(a.key) ?? 999) - (ORDER.get(b.key) ?? 999))
    .map((p) => ({
      key: p.key,
      label: LABEL.get(p.key) ?? p.key,
      owner: p.owner ? 'yes' : 'no',
      manager: p.key === 'employees:view' && p.manager ? 'view' : p.manager ? 'yes' : 'no',
    }));
}

/** "At the counter": the confirmed POS rules (02 §7.2) with the refund limit from #87. */
export function counterRules(editLimitPaise: number): {
  label: string;
  cashier: Cell;
  manager: Cell;
}[] {
  const limit = formatInr(editLimitPaise);
  return [
    { label: 'Bill at the counter', cashier: 'yes', manager: 'yes' },
    { label: `Edit own bill, refund up to ${limit}`, cashier: 'yes', manager: 'yes' },
    { label: `Refund above ${limit}`, cashier: 'pin', manager: 'yes' },
    { label: "Edit another cashier's bill", cashier: 'pin', manager: 'yes' },
    { label: 'Void a bill (remove every item)', cashier: 'pin', manager: 'yes' },
    { label: 'Approve edits with their PIN', cashier: 'no', manager: 'yes' },
  ];
}
