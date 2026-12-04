import { describe, expect, it } from 'vitest';

import {
  advanceLine,
  billsSub,
  budgetRow,
  budgetSub,
  monthLabel,
  monthsLeftText,
  nextDeductionText,
  spentSub,
} from './texts';

describe('Overview KPI subs (03 C.14)', () => {
  it('spent: delta against last month days 1–D, or just the payments', () => {
    expect(spentSub({ deltaPct: 3, payments: 16 }, '2026-11', '2026-11-17')).toBe(
      '▲ 3% vs Oct 1–17 · 16 payments',
    );
    expect(spentSub({ deltaPct: -12, payments: 1 }, '2026-01', '2026-01-09')).toBe(
      '▼ 12% vs Dec 1–9 · 1 payments',
    );
    expect(spentSub({ deltaPct: null, payments: 4 }, '2026-11', '2026-11-17')).toBe('4 payments');
  });

  it('clamps the day to the previous month and uses the whole month for a past month', () => {
    expect(spentSub({ deltaPct: 2, payments: 9 }, '2026-12', '2026-12-31')).toBe(
      '▲ 2% vs Nov 1–30 · 9 payments',
    );
    expect(spentSub({ deltaPct: 2, payments: 9 }, '2026-03', '2026-03-31')).toBe(
      '▲ 2% vs Feb 1–28 · 9 payments',
    );
    expect(spentSub({ deltaPct: 2, payments: 9 }, '2026-11', '2026-12-01')).toBe(
      '▲ 2% vs Oct 1–30 · 9 payments',
    );
  });

  it('bills to pay: count with the next due date, or nothing due', () => {
    expect(billsSub({ totalPaise: 0, count: 0, nextDueOn: null })).toBe('nothing due');
    expect(billsSub({ totalPaise: 980_000, count: 1, nextDueOn: '2026-11-22' })).toBe(
      '1 bill · next due 22-11-2026',
    );
    expect(billsSub({ totalPaise: 1_664_000, count: 2, nextDueOn: '2026-11-22' })).toBe(
      '2 bills · next due 22-11-2026',
    );
  });

  it('month labels', () => {
    expect(monthLabel('2026-11')).toBe('Nov 2026');
  });
});

describe('Spending vs budget rows', () => {
  it('names each status and sizes the bar', () => {
    expect(
      budgetSub({ spentInBudgetedPaise: 18_503_900, totalBudgetPaise: 23_150_000, usedPct: 80 }),
    ).toBe('₹1,85,039 of ₹2,31,500 budget used · 80%');
    const base = {
      categoryId: 1,
      name: 'x',
      color: '#000',
      spentPaise: 515_000,
      budgetPaise: 300_000,
    };
    expect(budgetRow({ ...base, status: 'over', overPaise: 215_000 }, 1_000_000)).toEqual({
      text: '₹2,150 over ₹3,000',
      danger: true,
      barPct: 100,
    });
    expect(
      budgetRow({ ...base, spentPaise: 150_000, status: 'within', pct: 50 }, 1_000_000),
    ).toEqual({
      text: '50% of ₹3,000',
      danger: false,
      barPct: 50,
    });
    expect(budgetRow({ ...base, budgetPaise: 0, status: 'no_budget' }, 1_030_000)).toEqual({
      text: 'no budget',
      danger: false,
      barPct: 50,
    });
    expect(
      budgetRow(
        { ...base, budgetPaise: 0, spentPaise: 0, status: 'recovered_from_salary' },
        1_000_000,
      ),
    ).toEqual({ text: 'recovered from salary', danger: false, barPct: 0 });
  });
});

describe('advance texts', () => {
  it('running advance line', () => {
    expect(advanceLine({ emiPaise: 100_000, monthsLeft: 2 })).toBe(
      '₹1,000 / month from salary · 2 left',
    );
    expect(advanceLine({ emiPaise: 0, monthsLeft: null })).toBe('no deduction set');
  });

  it('months left and next deduction', () => {
    expect(monthsLeftText(1)).toBe('1 month left');
    expect(monthsLeftText(3)).toBe('3 months left');
    expect(monthsLeftText(null)).toBe('no deduction');
    expect(nextDeductionText({ kind: 'booked', amountPaise: 100_000 }, '2026-11-01')).toBe(
      '₹1,000 deducted from Nov 2026 salary',
    );
    expect(nextDeductionText({ kind: 'planned', amountPaise: 50_000 }, '2026-11-01')).toBe(
      '₹500 from Nov 2026 salary',
    );
    expect(nextDeductionText({ kind: 'next_month' }, null)).toBe('From next month’s salary');
    expect(nextDeductionText({ kind: 'not_set' }, null)).toBe('Set a monthly deduction');
  });
});
