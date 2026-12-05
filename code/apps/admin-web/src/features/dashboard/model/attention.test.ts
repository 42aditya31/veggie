import { describe, expect, it } from 'vitest';

import { attentionRow } from './attention';

describe('Needs attention rows (03 C.5)', () => {
  it('composes title, sub and link per kind with exact singulars', () => {
    expect(attentionRow({ kind: 'costs_not_entered', count: 1 })).toMatchObject({
      title: "Today's cost not entered for 1 product",
      sub: 'Prices stay at yesterday’s rate until you do',
      href: '/prices',
    });
    expect(attentionRow({ kind: 'costs_not_entered', count: 12 }).title).toBe(
      "Today's cost not entered for 12 products",
    );
    expect(
      attentionRow({
        kind: 'bills_due_this_week',
        count: 2,
        amountPaise: 1_664_000,
        payees: ['Shree Dairy · 15-day credit', 'Adani Electricity · shop meter'],
      }),
    ).toMatchObject({
      title: '2 bills due this week · ₹16,640',
      sub: 'Shree Dairy · Adani Electricity',
      href: '/expenses',
    });
    expect(
      attentionRow({ kind: 'salary_still_to_pay', amountPaise: 1_550_000, dueOn: '2026-12-05' }),
    ).toMatchObject({
      title: 'Salary still to pay · ₹15,500',
      sub: 'Due by 05-12-2026',
      href: '/employees',
    });
    expect(
      attentionRow({ kind: 'stock_mismatches', count: 1, productNames: ['Onion'] }),
    ).toMatchObject({
      title: '1 stock mismatch',
      sub: 'Onion sold below zero',
      href: '/stock?tab=mismatches',
    });
    expect(
      attentionRow({
        kind: 'running_low',
        count: 2,
        items: [
          { productId: 1, name: 'Onion', unit: 'kg', onHandMilli: 2_000 },
          { productId: 2, name: 'Coriander', unit: 'bunch', onHandMilli: 3_000 },
        ],
      }),
    ).toMatchObject({
      title: '2 items running low',
      sub: 'Onion 2 kg · Coriander 3 bunch',
      href: '/stock',
    });
    expect(attentionRow({ kind: 'day_not_closed', businessDate: '2026-12-05' })).toMatchObject({
      title: 'Day not closed yet',
      sub: 'Count notes and coins after 9 PM',
      href: '/payments',
    });
  });
});
