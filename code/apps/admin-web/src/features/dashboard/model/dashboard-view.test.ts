import { dashboardFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  expensesDelta,
  flowColumns,
  greeting,
  hourLabel,
  hourValueLabel,
  kpiCards,
  quickActions,
  rangeLabel,
  salesDelta,
  splitLegend,
  stripTiles,
} from './dashboard-view';

const O = dashboardFixtures.summaryOwner;
const M = dashboardFixtures.summaryManager;

describe('greeting and range (03 C.5)', () => {
  it('greets by the IST hour', () => {
    expect(greeting('Anil', new Date('2026-12-02T05:00:00.000Z'))).toBe('Good morning, Anil');
    expect(greeting('Anil', new Date('2026-12-02T08:00:00.000Z'))).toBe('Good afternoon, Anil');
    expect(greeting('Anil', new Date('2026-12-02T12:00:00.000Z'))).toBe('Good evening, Anil');
  });

  it('range sub-labels [Confirmed formats]', () => {
    expect(rangeLabel({ range: 'today', from: '2026-11-17', to: '2026-11-17' })).toBe(
      'Tue, 17-11-2026 · live',
    );
    expect(rangeLabel({ range: 'last_7_days', from: '2026-11-11', to: '2026-11-17' })).toBe(
      'Wed 11 – Tue 17 Nov 2026',
    );
    expect(rangeLabel({ range: 'this_month', from: '2026-11-01', to: '2026-11-17' })).toBe(
      '1 – 17 Nov 2026',
    );
  });
});

describe('KPI cards', () => {
  it('sales delta: up is good', () => {
    expect(salesDelta(O.sales)).toEqual({ text: '▲ 5% vs yesterday', good: true });
    expect(salesDelta({ ...O.sales, deltaPct: -8, compare: 'last_week' })).toEqual({
      text: '▼ 8% vs last week',
      good: false,
    });
    expect(salesDelta({ ...O.sales, compare: null })).toBeNull();
  });

  it('expenses delta: down is good; the comparison window by its dates', () => {
    const e = { ...O.expensesPaid, deltaPct: 12 };
    expect(expensesDelta(e)).toEqual({ text: '▲ 12% vs yesterday', good: false });
    expect(
      expensesDelta({ ...e, deltaPct: -4, compareFrom: '2026-11-25', compareTo: '2026-12-01' }),
    ).toEqual({ text: '▼ 4% vs last week', good: true });
    expect(expensesDelta({ ...e, compareFrom: '2026-10-01', compareTo: '2026-10-17' })?.text).toBe(
      '▲ 12% vs Oct 1–17',
    );
    expect(expensesDelta(O.expensesPaid)).toBeNull();
  });

  it('owner cards', () => {
    expect(kpiCards(O)).toEqual([
      {
        label: 'Sales',
        dot: 'primary',
        value: '₹12,400',
        tone: 'default',
        delta: { text: '▲ 5% vs yesterday', good: true },
        sub: '62 bills & orders',
      },
      {
        label: 'Expenses paid',
        dot: 'accent',
        value: '₹3,000',
        tone: 'default',
        delta: null,
        sub: '3 payments',
      },
      {
        label: 'Net cash',
        dot: 'leaf',
        value: '₹9,400',
        tone: 'default',
        delta: null,
        sub: 'sales minus expenses paid',
      },
      {
        label: 'Est. gross profit',
        dot: 'sky',
        value: '₹3,968',
        tone: 'default',
        delta: null,
        sub: '~32% of sales, from your margins',
      },
    ]);
  });

  it("negative net cash, and the Manager's hidden profit", () => {
    const [, , net] = kpiCards({ ...O, netCashPaise: -50_000 });
    expect(net).toMatchObject({ value: '− ₹500', tone: 'danger', dot: 'danger' });
    const gp = kpiCards(M)[3];
    expect(gp).toMatchObject({ value: '₹ ••••', sub: 'owner only' });
  });
});

describe('strip and quick actions', () => {
  it('eight tiles with their links; ‡ values hidden for the Manager', () => {
    const owner = stripTiles(O.strip);
    expect(owner.map((t) => [t.label, t.value, t.href])).toEqual([
      ['Average bill', '₹200', '/invoices'],
      ['Udhaar outstanding', '₹1,200', '/customers?filter=udhaar'],
      ['Bills to pay', '₹9,800', '/expenses'],
      ['Salary still to pay', '₹4,000', '/employees'],
      ['Staff advances', '₹1,500', '/expenses?tab=advances'],
      ['Stock value at cost', '₹22,500', '/stock'],
      ['Wastage today', '₹60', '/stock?tab=wastage'],
      ['Customers with udhaar', '4', '/customers?filter=udhaar'],
    ]);
    const manager = stripTiles(M.strip);
    expect(manager[3]?.value).toBe('₹ ••••');
    expect(manager[5]?.value).toBe('₹ ••••');
    expect(manager[6]?.value).toBe('₹ ••••');
  });

  it('quick actions [Confirmed copy]', () => {
    expect(quickActions(O.quickActions).map((q) => [q.title, q.sub, q.href])).toEqual([
      ["Enter today's costs", '38 of 42 updated today', '/prices'],
      ['Add an expense', 'With a photo of the bill', '/expenses?expense=new'],
      ['Close the day', 'Count cash and approve', '/payments'],
      ['Stock & wastage', '2 items running low', '/stock'],
    ]);
  });
});

describe('charts', () => {
  it('money flow columns: labels, out-of-range days and tooltips', () => {
    const cols = flowColumns(dashboardFixtures.moneyFlow.days, '2026-12-02', 'today');
    expect(cols).toEqual([
      {
        key: '2026-11-26',
        label: 'Thu 26',
        inRange: false,
        salesPaise: 1_100_000,
        expensesPaise: 0,
        tip: '26 Nov: sales ₹11,000 · expenses ₹0',
      },
      {
        key: '2026-12-02',
        label: 'Today',
        inRange: true,
        salesPaise: 1_240_000,
        expensesPaise: 300_000,
        tip: 'Today: sales ₹12,400 · expenses ₹3,000',
      },
    ]);
    expect(
      flowColumns(dashboardFixtures.moneyFlow.days, '2026-12-03', 'this_month')[0]?.label,
    ).toBe('26');
  });

  it('hours and their value labels', () => {
    expect([7, 11, 12, 13, 20].map(hourLabel)).toEqual(['7 AM', '11 AM', '12 PM', '1 PM', '8 PM']);
    expect(hourValueLabel(210_000)).toBe('2.1k');
    expect(hourValueLabel(100_000)).toBe('1k');
    expect(hourValueLabel(85_000)).toBe('₹850');
    expect(hourValueLabel(0)).toBe('');
  });

  it('payment split legend: share of collected, 0 when nothing collected', () => {
    expect(splitLegend(O.paymentSplit).map((s) => [s.name, s.value, s.pct])).toEqual([
      ['Cash', '₹7,000', '56%'],
      ['UPI', '₹5,400', '44%'],
      ['Udhaar', '₹0', '0%'],
    ]);
    expect(
      splitLegend({ cashPaise: 0, upiPaise: 0, udhaarPaise: 0, collectedPaise: 0 }).map(
        (s) => s.pct,
      ),
    ).toEqual(['0%', '0%', '0%']);
  });
});
