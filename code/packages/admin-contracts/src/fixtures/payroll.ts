import type { ErrorEnvelope } from '@vp/api-core';

import type {
  AdvancesResponse,
  PayAdvanceRequest,
  PayAdvanceResponse,
  PayEmployeeRequest,
  PayEmployeeResponse,
  PayPeriodRow,
  RunningAdvancesResponse,
} from '../payroll';

/**
 * Example data for the payroll endpoints (13 §9): Pooja's first salary payment of Nov 2026 books
 * her ₹1,000 advance recovery and leaves ₹4,000 to pay (QA anchor E8).
 */

const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

const error = (code: string, message: string, details?: Record<string, unknown>) =>
  ({
    error: { code, message, requestId: REQUEST_ID, ...(details ? { details } : {}) },
  }) satisfies ErrorEnvelope;

export const payrollFixtures = {
  paySalaryRequest: {
    kind: 'salary',
    amountPaise: 800_000,
    mode: 'upi',
  } satisfies PayEmployeeRequest,
  paySalaryResponse: {
    payments: [
      {
        code: 'SAL-00030',
        kind: 'recovery',
        payMonth: '2026-11-01',
        amountPaise: 100_000,
        paidOn: '2026-11-05',
        mode: 'deducted',
        reference: 'Advance recovery',
        note: 'Advance balance ₹1,000',
      },
      {
        code: 'SAL-00031',
        kind: 'salary',
        payMonth: '2026-11-01',
        amountPaise: 800_000,
        paidOn: '2026-11-05',
        mode: 'upi',
        reference: 'UPI transfer',
        note: 'Part payment · ₹4,000 balance',
      },
    ],
    advance: null,
    salaryCard: {
      payMonth: '2026-11-01',
      dueOn: '2026-12-05',
      grossPaise: 1_300_000,
      recoveryPaise: 100_000,
      recoveryBooked: true,
      duePaise: 1_200_000,
      paidPaise: 800_000,
      leftPaise: 400_000,
      status: 'partial',
    },
  } satisfies PayEmployeeResponse,
  payAdvanceRequest: {
    employeeCode: 'EMP-003',
    amountPaise: 250_000,
    reason: 'School fees',
    recoveryMonths: 3,
    mode: 'cash',
  } satisfies PayAdvanceRequest,
  payAdvanceResponse: {
    advance: {
      code: 'ADV-008',
      amountPaise: 250_000,
      reason: 'School fees',
      recoveryMonths: 3,
      perMonthPaise: 83_400,
    },
    payment: { code: 'SAL-00032' },
    employee: { code: 'EMP-003', advanceBalancePaise: 350_000, advanceEmiPaise: 183_400 },
  } satisfies PayAdvanceResponse,
  payPeriod: {
    month: '2026-12-01',
    dueOn: '2027-01-05',
    closedAt: null,
    isCurrent: true,
  } satisfies PayPeriodRow,
  advances: {
    items: [
      {
        code: 'ADV-008',
        employee: { code: 'EMP-003', name: 'Pooja Patil' },
        amountPaise: 250_000,
        reason: 'School fees',
        paidOn: '2026-11-20',
        recoveryMonths: 3,
        perMonthPaise: 83_400,
        mode: 'cash',
        reference: 'Cash voucher',
      },
    ],
    nextCursor: null,
  } satisfies AdvancesResponse,
  running: {
    kpis: {
      outstandingPaise: 350_000,
      recoveryThisPeriodPaise: 100_000,
      staffWithAdvance: 1,
      givenThisYearPaise: 550_000,
    },
    payPeriod: { month: '2026-11-01' },
    items: [
      {
        employee: { code: 'EMP-003', name: 'Pooja Patil' },
        givenPaise: 550_000,
        recoveredPaise: 200_000,
        balancePaise: 350_000,
        emiPaise: 183_400,
        monthsLeft: 2,
        nextDeduction: { kind: 'booked', amountPaise: 100_000 },
      },
    ],
  } satisfies RunningAdvancesResponse,
  salaryAlreadyPaid: error(
    'SALARY_ALREADY_PAID',
    'Nov 2026 salary is already fully paid. Use Advance or Bonus.',
  ),
  salaryExceedsRemaining: error(
    'SALARY_EXCEEDS_REMAINING',
    'Only ₹4,000 of Nov 2026 salary is left. Pay the extra as Bonus.',
  ),
  advanceExceedsSalary: error(
    'ADVANCE_EXCEEDS_SALARY',
    'An advance can’t be more than one month’s salary (₹13,000).',
  ),
  noOpenPayPeriod: error('NO_OPEN_PAY_PERIOD', 'Open the next pay month first.'),
  idempotencyKeyReused: error(
    'IDEMPOTENCY_KEY_REUSED',
    'This request was already sent with different details.',
  ),
};
