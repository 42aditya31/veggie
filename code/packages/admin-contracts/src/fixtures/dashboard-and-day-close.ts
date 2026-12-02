import type { AttentionResponse } from '../dashboard';
import type { ReopenDayCloseResponse } from '../day-close';

/** Example data for #5 and #38 (13 §9). */
export const dashboardFixtures = {
  attentionResponse: {
    items: [
      { kind: 'costs_not_entered', count: 4 },
      {
        kind: 'bills_due_this_week',
        count: 1,
        amountPaise: 980_000,
        payees: ['Shree Dairy · 15-day credit'],
      },
      { kind: 'salary_still_to_pay', amountPaise: 400_000, dueOn: '2027-01-05' },
      { kind: 'stock_mismatches', count: 1, productNames: ['Chilli'] },
      {
        kind: 'running_low',
        count: 1,
        items: [{ productId: 3, name: 'Ginger', unit: 'kg', onHandMilli: 2_000 }],
      },
      { kind: 'day_not_closed', businessDate: '2026-12-02' },
    ],
  } satisfies AttentionResponse,
};

export const dayCloseFixtures = {
  reopenResponse: {
    businessDate: '2026-12-01',
    status: 'reopened',
    reopenedBy: { id: 1, name: 'Anil Shah' },
    reopenedAt: '2026-12-02T06:00:00.000Z',
  } satisfies ReopenDayCloseResponse,
};
