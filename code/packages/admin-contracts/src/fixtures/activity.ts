import type { SseEnvelope } from '@vp/api-core';

import type { ActivityResponse } from '../activity';

/** Example data for #90 and #91 (13 §9): a morning at the shop, newest first. */
const owner = {
  items: [
    {
      seq: 1_042,
      activityType: 'staff',
      text: 'Salary ₹4,000 paid · Pooja Patil',
      at: '2026-12-02T06:10:00.000Z',
      entity: { type: 'employee', id: 'EMP-003' },
      terminalCode: null,
    },
    {
      seq: 1_040,
      activityType: 'expense',
      text: 'Expense ₹9,800 · Mandi & suppliers',
      at: '2026-12-02T05:40:00.000Z',
      entity: { type: 'expense', id: 'EXP-0039' },
      terminalCode: null,
    },
    {
      seq: 1_037,
      activityType: 'price',
      text: "Today's cost entered for 3 items · prices updated",
      at: '2026-12-02T01:15:00.000Z',
      entity: { type: 'product', id: '1' },
      terminalCode: null,
    },
    {
      seq: 1_036,
      activityType: 'stock',
      text: 'Stock added: Tomato +5',
      at: '2026-12-02T01:05:00.000Z',
      entity: { type: 'product', id: '1' },
      terminalCode: null,
    },
  ],
  nextCursor: '1036',
} satisfies ActivityResponse;

export const activityFixtures = {
  owner,
  /** The same feed for the Manager: amounts in staff payments are hidden (04 §E.5). */
  manager: {
    ...owner,
    items: owner.items.map((item) =>
      item.activityType === 'staff' ? { ...item, text: 'Salary ₹ •••• paid · Pooja Patil' } : item,
    ),
  } satisfies ActivityResponse,
  empty: { items: [], nextCursor: null } satisfies ActivityResponse,
  /** The `data:` of two stream messages; clients refetch, they read nothing else from them. */
  stream: {
    changed: {
      seq: 1_042,
      type: 'staff.changed',
      at: '2026-12-02T06:10:00.000Z',
      entity: { type: 'employee', id: 'EMP-003' },
      payload: { employeeCode: 'EMP-003', change: 'payment' },
    },
    resync: {
      seq: 1_042,
      type: 'resync.required',
      at: '2026-12-02T06:10:00.000Z',
      entity: { type: 'stream', id: '' },
      payload: {},
    },
  } satisfies Record<string, SseEnvelope>,
};
