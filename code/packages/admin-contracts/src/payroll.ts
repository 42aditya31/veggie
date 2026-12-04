import { BusinessDate, cursorPage, Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, tooLongMessage } from './common';
import { EmployeeCodeParams, SalaryCard, StaffPayment } from './employees';

/**
 * Payroll & advances endpoints #46–#53 (04 §C.11). Payments are append-only, coded SAL-NNNNN,
 * advances ADV-NNN; every payment goes to the current pay month. #46 and #50 move money and take
 * an `Idempotency-Key` (13 §6).
 */

export const PaymentMode = z.enum(['cash', 'upi', 'bank']);
export const RecoveryMonths = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(6),
]);

const optionalReference = freeText(0, 80, tooLongMessage(80)).optional();

/** The drawer's pay form (#46): fields in the form's validation order. */
export const PayEmployeeRequest = z.object({
  kind: z.enum(['salary', 'advance', 'bonus']),
  amountPaise: z
    .number({ error: 'Enter an amount.' })
    .int('Enter an amount.')
    .positive('Enter an amount.'),
  mode: PaymentMode,
  /** Omitted → "Cash voucher", "UPI transfer" or "Bank transfer". */
  reference: optionalReference,
  /** Advance only; default 1 month. */
  recoveryMonths: RecoveryMonths.optional(),
});
export type PayEmployeeRequest = z.infer<typeof PayEmployeeRequest>;

export const PayEmployeeResponse = z.object({
  /** The booked recovery first, when this salary payment booked one. */
  payments: z.array(StaffPayment),
  advance: z.object({ code: z.string(), perMonthPaise: Paise }).nullable(),
  salaryCard: SalaryCard,
});
export type PayEmployeeResponse = z.infer<typeof PayEmployeeResponse>;

export const SetAdvanceEmiRequest = z.object({
  advanceEmiPaise: z
    .number({ error: 'Enter the monthly deduction.' })
    .int('Enter the monthly deduction.')
    .nonnegative('Enter the monthly deduction.'),
});
export type SetAdvanceEmiRequest = z.infer<typeof SetAdvanceEmiRequest>;
export const SetAdvanceEmiResponse = z.object({
  advanceEmiPaise: Paise,
  monthsLeft: z.number().int().nullable(),
});
export type SetAdvanceEmiResponse = z.infer<typeof SetAdvanceEmiResponse>;

export const PayPeriodRow = z.object({
  month: BusinessDate,
  dueOn: BusinessDate,
  closedAt: z.iso.datetime().nullable(),
  isCurrent: z.boolean(),
});
export type PayPeriodRow = z.infer<typeof PayPeriodRow>;
export const PayPeriodsResponse = z.object({ items: z.array(PayPeriodRow) });
export type PayPeriodsResponse = z.infer<typeof PayPeriodsResponse>;

export const OpenPayPeriodRequest = z.object({
  /**
   * The month the screen expects to open (`YYYY-MM-01`): the one after the latest. A second click
   * then finds it open (409) instead of opening the month after (review PR #1, F-19).
   */
  month: BusinessDate.refine((day) => day.endsWith('-01'), 'Refresh and try again.'),
  /** Default: the 5th of the month after the new pay month. */
  dueOn: z.iso.date({ error: 'Pick the due date.' }).optional(),
});
export type OpenPayPeriodRequest = z.infer<typeof OpenPayPeriodRequest>;

/** "Pay advance" modal (#50): fields in the modal's validation order. */
export const PayAdvanceRequest = z.object({
  employeeCode: z.string({ error: 'Pick the employee.' }).trim().min(1, 'Pick the employee.'),
  amountPaise: z
    .number({ error: 'Enter the amount.' })
    .int('Enter the amount.')
    .positive('Enter the amount.'),
  reason: freeText(1, 120, 'Add a short reason.', tooLongMessage(120)),
  recoveryMonths: RecoveryMonths,
  mode: PaymentMode,
  reference: optionalReference,
});
export type PayAdvanceRequest = z.infer<typeof PayAdvanceRequest>;

export const PayAdvanceResponse = z.object({
  advance: z.object({
    code: z.string(),
    amountPaise: Paise,
    reason: z.string(),
    recoveryMonths: RecoveryMonths,
    perMonthPaise: Paise,
  }),
  payment: z.object({ code: z.string() }),
  employee: z.object({ code: z.string(), advanceBalancePaise: Paise, advanceEmiPaise: Paise }),
});
export type PayAdvanceResponse = z.infer<typeof PayAdvanceResponse>;

export const AdvancesQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
});

const EmployeeRef = z.object({ code: z.string(), name: z.string() });

export const AdvanceRow = z.object({
  code: z.string(),
  employee: EmployeeRef,
  amountPaise: Paise,
  reason: z.string(),
  paidOn: BusinessDate,
  recoveryMonths: RecoveryMonths,
  perMonthPaise: Paise,
  mode: PaymentMode,
  reference: z.string(),
});
export const AdvancesResponse = cursorPage(AdvanceRow);
export type AdvancesResponse = z.infer<typeof AdvancesResponse>;

/** The four "next deduction" texts of the running list (04 #52). */
export const NextDeduction = z.object({
  kind: z.enum(['booked', 'planned', 'next_month', 'not_set']),
  amountPaise: Paise.optional(),
});

export const RunningAdvancesResponse = z.object({
  kpis: z.object({
    outstandingPaise: Paise,
    recoveryThisPeriodPaise: Paise,
    staffWithAdvance: z.number().int(),
    givenThisYearPaise: Paise,
  }),
  payPeriod: z.object({ month: BusinessDate }).nullable(),
  items: z.array(
    z.object({
      employee: EmployeeRef,
      givenPaise: Paise,
      recoveredPaise: Paise,
      balancePaise: Paise,
      emiPaise: Paise,
      monthsLeft: z.number().int().nullable(),
      nextDeduction: NextDeduction,
    }),
  ),
});
export type RunningAdvancesResponse = z.infer<typeof RunningAdvancesResponse>;

export const AdvanceEmployeeOptionsResponse = z.object({
  items: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      designation: z.string(),
      paysCashOnly: z.boolean(),
      advanceBalancePaise: Paise,
      advanceEmiPaise: Paise,
      monthlySalaryPaise: Paise.optional(), // ‡ left out for the Manager (AB-OQ-14)
    }),
  ),
});

export type AdvanceEmployeeOptionsResponse = z.infer<typeof AdvanceEmployeeOptionsResponse>;

/** #46: `payroll:pay` for salary and bonus, `advances:pay` for an advance, checked by kind. */
export const payEmployee = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/employees/{code}/payments`,
  request: { params: EmployeeCodeParams, body: PayEmployeeRequest },
  response: { 201: PayEmployeeResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'EMPLOYEE_INACTIVE',
    'NO_OPEN_PAY_PERIOD',
    'SALARY_ALREADY_PAID',
    'SALARY_EXCEEDS_REMAINING',
    'ADVANCE_EXCEEDS_SALARY',
    'IDEMPOTENCY_KEY_REUSED',
  ],
  auth: 'authenticated',
  idempotency: 'header',
});

export const setAdvanceEmi = defineAdminEndpoint({
  method: 'PUT',
  path: `${ADMIN_API_PREFIX}/employees/{code}/advance-emi`,
  request: { params: EmployeeCodeParams, body: SetAdvanceEmiRequest },
  response: { 200: SetAdvanceEmiResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'EMI_OUT_OF_RANGE'],
  auth: 'advances:change_emi',
});

export const listPayPeriods = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/pay-periods`,
  response: { 200: PayPeriodsResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'employees:view',
});

export const openPayPeriod = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/pay-periods`,
  request: { body: OpenPayPeriodRequest },
  response: { 201: PayPeriodRow },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'PAY_PERIOD_EXISTS'],
  auth: 'payroll:pay',
});

export const payAdvance = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/advances`,
  request: { body: PayAdvanceRequest },
  response: { 201: PayAdvanceResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'EMPLOYEE_INACTIVE',
    'NO_OPEN_PAY_PERIOD',
    'ADVANCE_EXCEEDS_SALARY',
    'IDEMPOTENCY_KEY_REUSED',
  ],
  auth: 'advances:pay',
  idempotency: 'header',
});

export const listAdvances = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/advances`,
  request: { query: AdvancesQuery },
  response: { 200: AdvancesResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'expenses:view',
});

export const listRunningAdvances = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/advances/running`,
  response: { 200: RunningAdvancesResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'expenses:view',
});

export const listAdvanceEmployeeOptions = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/advances/employee-options`,
  response: { 200: AdvanceEmployeeOptionsResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'advances:pay',
});
