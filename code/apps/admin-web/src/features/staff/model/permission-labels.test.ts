import { describe, expect, it } from 'vitest';

import { counterRules, matrixRows } from './permission-labels';

describe('back-office matrix rows (03 C.16)', () => {
  it('follows the label order, from the enforced map', () => {
    const rows = matrixRows([
      { key: 'settings:edit', owner: true, manager: false },
      { key: 'dashboard:view', owner: true, manager: true },
      { key: 'finance:view_cost_profit', owner: true, manager: false },
    ]);
    expect(rows.map((r) => r.label)).toEqual([
      'See the dashboard',
      'See cost & profit',
      'Change settings',
    ]);
    expect(rows[1]).toMatchObject({ owner: 'yes', manager: 'no' });
  });

  it('shows the Manager "view" lock on Employees & salary and an unlabelled key as itself', () => {
    const rows = matrixRows([
      { key: 'employees:view', owner: true, manager: true },
      { key: 'new:thing', owner: true, manager: true },
    ]);
    expect(rows[0]).toMatchObject({ label: 'Employees & salary', manager: 'view' });
    expect(rows[1]).toMatchObject({ label: 'new:thing', owner: 'yes', manager: 'yes' });
  });
});

describe('at the counter (03 C.16, 02 §7.2)', () => {
  it('names the refund limit from the settings', () => {
    expect(counterRules(50_000).map((r) => [r.label, r.cashier, r.manager])).toEqual([
      ['Bill at the counter', 'yes', 'yes'],
      ['Edit own bill, refund up to ₹500', 'yes', 'yes'],
      ['Refund above ₹500', 'pin', 'yes'],
      ["Edit another cashier's bill", 'pin', 'yes'],
      ['Void a bill (remove every item)', 'pin', 'yes'],
      ['Approve edits with their PIN', 'no', 'yes'],
    ]);
  });
});
