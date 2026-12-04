import { ErrorEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  AdvancesResponse,
  PayAdvanceRequest,
  PayAdvanceResponse,
  PayEmployeeRequest,
  PayEmployeeResponse,
  payAdvance,
  payEmployee,
  PayPeriodRow,
  RunningAdvancesResponse,
} from '../src';
import { payrollFixtures } from '../src/fixtures';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('payroll descriptors (04 §C.11)', () => {
  it('take an Idempotency-Key where money moves', () => {
    expect(payEmployee.idempotency).toBe('header');
    expect(payAdvance.idempotency).toBe('header');
  });
});

describe('requests', () => {
  it('pay form: "Enter an amount." first', () => {
    expect(
      firstMessage(PayEmployeeRequest.safeParse({ kind: 'salary', amountPaise: 0, mode: 'cash' })),
    ).toBe('Enter an amount.');
  });

  it.each([
    [{}, 'Pick the employee.'],
    [{ employeeCode: 'EMP-003' }, 'Enter the amount.'],
    [{ employeeCode: 'EMP-003', amountPaise: 100_000, reason: '  ' }, 'Add a short reason.'],
    [
      { employeeCode: 'EMP-003', amountPaise: 100_000, reason: 'Fees', recoveryMonths: 5 },
      expect.any(String),
    ],
  ])('pay advance modal: %j', (body, message) => {
    expect(
      firstMessage(PayAdvanceRequest.safeParse({ recoveryMonths: 2, mode: 'cash', ...body })),
    ).toEqual(message);
  });
});

describe('payroll fixtures', () => {
  it('parse with their schemas', () => {
    expect(PayEmployeeRequest.parse(payrollFixtures.paySalaryRequest)).toEqual(
      payrollFixtures.paySalaryRequest,
    );
    expect(PayEmployeeResponse.parse(payrollFixtures.paySalaryResponse).payments[0]?.kind).toBe(
      'recovery',
    );
    expect(PayAdvanceRequest.parse(payrollFixtures.payAdvanceRequest)).toEqual(
      payrollFixtures.payAdvanceRequest,
    );
    expect(PayAdvanceResponse.parse(payrollFixtures.payAdvanceResponse).advance.perMonthPaise).toBe(
      83_400,
    );
    expect(PayPeriodRow.parse(payrollFixtures.payPeriod).isCurrent).toBe(true);
    expect(AdvancesResponse.parse(payrollFixtures.advances).nextCursor).toBeNull();
    expect(RunningAdvancesResponse.parse(payrollFixtures.running).items).toHaveLength(1);
    for (const body of [
      payrollFixtures.salaryAlreadyPaid,
      payrollFixtures.salaryExceedsRemaining,
      payrollFixtures.advanceExceedsSalary,
      payrollFixtures.noOpenPayPeriod,
      payrollFixtures.idempotencyKeyReused,
    ]) {
      expect(ErrorEnvelope.parse(body)).toEqual(body);
    }
  });
});
