import { describe, expect, it } from 'vitest';

import { advanceInstalmentPaise, monthsLeft, payStatus, type PayStatusInput } from '../src';

const base: PayStatusInput = {
  grossPaise: 1_300_000,
  active: true,
  salaryPaidPaise: 0,
  recoveryBookedPaise: 0,
  emiPaise: 0,
  advanceBalancePaise: 0,
};

describe('payStatus (04 §C.10, the store’s empPay in paise)', () => {
  it('QA anchor E8: Pooja, ₹13,000 gross, ₹8,000 paid, EMI ₹1,000, balance ₹2,000', () => {
    expect(
      payStatus({
        ...base,
        salaryPaidPaise: 800_000,
        emiPaise: 100_000,
        advanceBalancePaise: 200_000,
      }),
    ).toEqual({
      plannedRecoveryPaise: 100_000,
      recoveryPaise: 100_000,
      duePaise: 1_200_000,
      leftPaise: 400_000,
      status: 'partial',
    });
  });

  it('is pending before any salary payment, paid once the due amount is reached', () => {
    expect(payStatus(base)).toMatchObject({
      duePaise: 1_300_000,
      leftPaise: 1_300_000,
      status: 'pending',
    });
    expect(payStatus({ ...base, salaryPaidPaise: 1_300_000 })).toMatchObject({
      leftPaise: 0,
      status: 'paid',
    });
  });

  it('uses the booked recovery once there is one, and plans none on top', () => {
    expect(
      payStatus({
        ...base,
        salaryPaidPaise: 1_200_000,
        recoveryBookedPaise: 100_000,
        emiPaise: 100_000,
        advanceBalancePaise: 100_000,
      }),
    ).toMatchObject({
      plannedRecoveryPaise: 0,
      recoveryPaise: 100_000,
      duePaise: 1_200_000,
      status: 'paid',
    });
  });

  it('caps the planned recovery at the EMI, the balance and the unpaid salary', () => {
    const planned = (input: Partial<PayStatusInput>) =>
      payStatus({ ...base, ...input }).plannedRecoveryPaise;
    expect(planned({ emiPaise: 300_000, advanceBalancePaise: 50_000 })).toBe(50_000);
    expect(
      planned({ emiPaise: 300_000, advanceBalancePaise: 900_000, salaryPaidPaise: 1_200_000 }),
    ).toBe(100_000);
    expect(
      planned({ emiPaise: 300_000, advanceBalancePaise: 900_000, salaryPaidPaise: 1_300_000 }),
    ).toBe(0);
  });

  it('marks an inactive employee inactive and plans no recovery', () => {
    expect(
      payStatus({ ...base, active: false, emiPaise: 100_000, advanceBalancePaise: 100_000 }),
    ).toMatchObject({ plannedRecoveryPaise: 0, status: 'inactive' });
  });
});

describe('advance instalments (04 §C.11)', () => {
  it('rounds each month up to a whole rupee: ₹2,500 over 3 months is ₹834 + ₹834 + ₹832', () => {
    expect(advanceInstalmentPaise(250_000, 3)).toBe(83_400);
    expect(advanceInstalmentPaise(300_000, 3)).toBe(100_000);
    expect(advanceInstalmentPaise(100_000, 1)).toBe(100_000);
  });

  it('counts the months left at the current deduction', () => {
    expect(monthsLeft(200_000, 100_000)).toBe(2);
    expect(monthsLeft(250_000, 100_000)).toBe(3);
    expect(monthsLeft(200_000, 0)).toBeNull();
  });
});
