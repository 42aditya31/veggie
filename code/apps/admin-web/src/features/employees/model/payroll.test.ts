import { employeesFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { advanceTileSub, canOpenMonth, nextPayMonth, paySub, tenureLabel } from './payroll';

const pooja = employeesFixtures.list.items[0];

describe('nextPayMonth (C.13 "Open {next Mon YYYY}")', () => {
  it('is the month after the latest one, or the current month when none', () => {
    expect(nextPayMonth('2026-11-01', '2026-12-05')).toBe('2026-12-01');
    expect(nextPayMonth('2026-12-01', '2026-12-05')).toBe('2027-01-01');
    expect(nextPayMonth(null, '2026-12-05')).toBe('2026-12-01');
  });
});

describe('tenureLabel (C.13 "Joined")', () => {
  it('counts calendar months against today', () => {
    expect(tenureLabel('2026-12-01', '2026-12-05')).toBe('new this month');
    expect(tenureLabel('2026-07-20', '2026-12-05')).toBe('5 mo');
    expect(tenureLabel('2025-06-01', '2026-12-05')).toBe('1 yr 6 mo');
    expect(tenureLabel('2024-12-10', '2026-12-05')).toBe('2 yr 0 mo');
  });
});

describe('paySub (C.13 pay column)', () => {
  const dueOn = '2026-12-05';

  it('partial: what is left, nothing for the Manager', () => {
    if (pooja === undefined) throw new Error('fixture');
    expect(paySub(pooja.pay, dueOn, '2026-12-01')).toBe('₹4,000 left');
    expect(paySub({ status: 'partial', lastSalaryPaidOn: null }, dueOn, '2026-12-01')).toBeNull();
  });

  it('pending: due until the due date, overdue after it', () => {
    const pending = { status: 'pending' as const, lastSalaryPaidOn: null };
    expect(paySub(pending, dueOn, '2026-12-05')).toBe('due 05-12-2026');
    expect(paySub(pending, dueOn, '2026-12-06')).toBe('overdue since 05-12-2026');
  });

  it('paid: the day it was paid; inactive: nothing', () => {
    expect(paySub({ status: 'paid', lastSalaryPaidOn: '2026-11-30' }, dueOn, '2026-12-01')).toBe(
      'on 30-11-2026',
    );
    expect(paySub({ status: 'inactive', lastSalaryPaidOn: null }, dueOn, '2026-12-01')).toBeNull();
  });
});

describe('canOpenMonth (the backend refuses a month that has not started)', () => {
  it('allows the current month or an earlier one only', () => {
    expect(canOpenMonth('2026-12-01', '2026-12-05')).toBe(true);
    expect(canOpenMonth('2027-01-01', '2026-12-05')).toBe(false);
    expect(canOpenMonth('2026-11-01', '2026-12-05')).toBe(true);
  });
});

describe('advanceTileSub ("Advance outstanding" tile)', () => {
  it('names the deduction, says when none is set, or nothing to recover', () => {
    expect(advanceTileSub(200_000, 100_000)).toBe('₹1,000 / month from salary');
    expect(advanceTileSub(200_000, 0)).toBe('no deduction set');
    expect(advanceTileSub(0, 0)).toBe('nothing to recover');
    expect(advanceTileSub(undefined, undefined)).toBeUndefined();
  });
});
