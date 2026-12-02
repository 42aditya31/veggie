import { MobileNumber } from '@vp/api-core';
import { z } from 'zod';

import { MobileNumberInput } from './auth';
import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, tooLongMessage } from './common';

/**
 * Employees endpoints #42–#45 (04 §C.10). Fields marked ‡ are left out for the Manager, who sees
 * the register but no salary figures (02 §7.1 "salary totals", 04 §E.5): they are optional here.
 */

const Paise = z.number().int();
const BusinessDate = z.iso.date();

export const EmployeeStatus = z.enum(['active', 'inactive']);
export const EmployeePayStatus = z.enum(['paid', 'partial', 'pending', 'inactive']);
export const CashierRole = z.enum(['cashier', 'manager']);

/** The "Role / designation" chips of "Add employee"; stored as their labels (04 #44). */
export const NewEmployeeDesignation = z.enum(
  ['cashier', 'store_manager', 'delivery_rider', 'packer_helper', 'cleaner'],
  { error: 'Role is required.' },
);
export type NewEmployeeDesignation = z.infer<typeof NewEmployeeDesignation>;

export const EmployeeRow = z.object({
  code: z.string(),
  name: z.string(),
  designation: z.string(),
  shiftText: z.string(),
  joinedOn: BusinessDate,
  monthlySalaryPaise: Paise.positive().optional(), // ‡
  mobile: MobileNumber,
  status: EmployeeStatus,
  pay: z.object({
    status: EmployeePayStatus,
    leftPaise: Paise.nonnegative().optional(), // ‡
    /** The latest salary payment of the current pay month. */
    lastSalaryPaidOn: BusinessDate.nullable(),
  }),
  posLogin: z
    .object({ cashierCode: z.string(), role: CashierRole, active: z.boolean() })
    .nullable(),
  /** `updated_at` in epoch ms; send it back as `If-Match` (04 §C.0.1). */
  version: z.number().int().nonnegative(),
});
export type EmployeeRow = z.infer<typeof EmployeeRow>;

export const EmployeesQuery = z.object({
  /** Part of the name, designation, code or mobile digits, any case. */
  q: z.string().trim().max(80).optional(),
  payStatus: z.enum(['paid', 'partial', 'pending']).optional(),
});

export const EmployeesResponse = z.object({
  items: z.array(EmployeeRow),
  summary: z.object({
    activeCount: z.number().int(),
    inactiveCount: z.number().int(),
    /** Active POS logins linked to employees. */
    withPosLogin: z.number().int(),
    monthlyPayrollPaise: Paise.optional(), // ‡
    paidCount: z.number().int(),
    stillToPayPaise: Paise.optional(), // ‡
    stillToPayCount: z.number().int(),
    chipCounts: z.object({
      all: z.number().int(),
      paid: z.number().int(),
      partial: z.number().int(),
      pending: z.number().int(),
    }),
    payPeriod: z.object({ month: BusinessDate, dueOn: BusinessDate }).nullable(),
    /** A preview of the next code, e.g. "EMP-007"; not taken until an employee is added. */
    nextEmployeeCode: z.string(),
  }),
});
export type EmployeesResponse = z.infer<typeof EmployeesResponse>;

export const EmployeeCodeParams = z.object({ code: z.string().min(1).max(20) });

export const StaffPayment = z.object({
  code: z.string(),
  kind: z.enum(['salary', 'advance', 'recovery', 'bonus']),
  payMonth: BusinessDate,
  amountPaise: Paise.positive().optional(), // ‡
  paidOn: BusinessDate,
  mode: z.enum(['cash', 'upi', 'bank', 'deducted']),
  reference: z.string(),
  /** "Part payment · ₹4,000 balance"; the Manager reads "Part payment · ₹ •••• balance" (04 §E.5). */
  note: z.string(),
});

export type StaffPayment = z.infer<typeof StaffPayment>;

/** The drawer's salary card for the current pay month. */
export const SalaryCard = z.object({
  payMonth: BusinessDate,
  dueOn: BusinessDate,
  grossPaise: Paise.optional(), // ‡
  recoveryPaise: Paise.optional(), // ‡
  recoveryBooked: z.boolean(),
  duePaise: Paise.optional(), // ‡
  paidPaise: Paise.optional(), // ‡
  leftPaise: Paise.optional(), // ‡
  status: EmployeePayStatus,
});

export type SalaryCard = z.infer<typeof SalaryCard>;

export const EmployeeDetail = EmployeeRow.extend({
  details: z.object({
    email: z.string(),
    address: z.string(),
    emergencyContact: z.string(),
    idProofMasked: z.string(),
    salaryAccountMasked: z.string().optional(), // ‡
    paysCashOnly: z.boolean(),
    weeklyOff: z.string(),
    leavesThisMonth: z.number().int(),
  }),
  stats: z.object({
    /** Σ salary payments of pay months in the current calendar year. */
    salaryPaidThisYearPaise: Paise.optional(), // ‡
    /** Every salary payment on file. */
    salaryPaymentsCount: z.number().int(),
    advanceBalancePaise: Paise.optional(), // ‡
    advanceEmiPaise: Paise.optional(), // ‡
  }),
  /** Null only before any pay month exists (the required seed opens the first). */
  salaryCard: SalaryCard.nullable(),
  /** Every payment, newest first. */
  payments: z.array(StaffPayment),
});
export type EmployeeDetail = z.infer<typeof EmployeeDetail>;

export const EmployeeConflictDetails = z.object({ current: EmployeeDetail });

/** "Add employee" (#44): fields in the modal's validation order (04 §B.5). */
export const AddEmployeeRequest = z.object({
  name: freeText(1, 80, 'Enter the full name.'),
  mobile: MobileNumberInput,
  monthlySalaryPaise: z
    .number({ error: 'Enter the monthly salary.' })
    .int('Enter the monthly salary.')
    .positive('Enter the monthly salary.'),
  joinedOn: z.iso.date({ error: 'Pick the joining date.' }),
  /** Omitted → "9 AM – 6 PM". */
  shiftText: freeText(1, 40, tooLongMessage(40)).optional(),
  designation: NewEmployeeDesignation,
  /** Only Cashier and Store manager get a POS login. */
  createPosLogin: z.boolean(),
});
export type AddEmployeeRequest = z.infer<typeof AddEmployeeRequest>;

export const AddEmployeeResponse = z.object({
  employee: EmployeeRow,
  /** The 4-digit PIN appears in this response only. */
  posLogin: z
    .object({ cashierCode: z.string(), role: CashierRole, pin: z.string().regex(/^\d{4}$/) })
    .nullable(),
});
export type AddEmployeeResponse = z.infer<typeof AddEmployeeResponse>;

const MASKED_MESSAGE = 'Enter only the last 4 digits, e.g. HDFC •••• 2207.';
/** A masked number (ID proof, salary account): never 6 or more digits in a row (14 §4.4). */
const maskedNumber = freeText(0, 40, tooLongMessage(40)).refine(
  (value) => !/\d{6,}/.test(value),
  MASKED_MESSAGE,
);
const optionalText = (max: number) => freeText(0, max, tooLongMessage(max)).optional();

/** "Save changes" (#45): only the changed fields; name and joining date are not editable. */
export const UpdateEmployeeRequest = z.object({
  designation: freeText(1, 60, 'Role is required.', tooLongMessage(60)).optional(),
  monthlySalaryPaise: z
    .number({ error: 'Enter a monthly salary.' })
    .int('Enter a monthly salary.')
    .positive('Enter a monthly salary.')
    .optional(),
  mobile: MobileNumberInput.optional(),
  email: optionalText(120),
  shiftText: optionalText(40),
  weeklyOff: optionalText(20),
  address: optionalText(300),
  emergencyContact: optionalText(120),
  idProofMasked: maskedNumber.optional(),
  salaryAccountMasked: maskedNumber.optional(),
  status: EmployeeStatus.optional(),
});
export type UpdateEmployeeRequest = z.infer<typeof UpdateEmployeeRequest>;

export const UpdateEmployeeResponse = z.object({
  employee: EmployeeRow,
  /** True when deactivating the employee also turned off their POS login. */
  cashierDisabled: z.boolean(),
});
export type UpdateEmployeeResponse = z.infer<typeof UpdateEmployeeResponse>;

export const listEmployees = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/employees`,
  request: { query: EmployeesQuery },
  response: { 200: EmployeesResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'employees:view',
});

export const getEmployee = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/employees/{code}`,
  request: { params: EmployeeCodeParams },
  response: { 200: EmployeeDetail },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'employees:view',
});

export const addEmployee = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/employees`,
  request: { body: AddEmployeeRequest },
  response: { 201: AddEmployeeResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'DUPLICATE_EMPLOYEE_MOBILE',
    'DUPLICATE_CASHIER_NAME',
    'RATE_LIMITED',
  ],
  auth: 'employees:manage',
});

export const updateEmployee = defineAdminEndpoint({
  method: 'PATCH',
  path: `${ADMIN_API_PREFIX}/employees/{code}`,
  request: { params: EmployeeCodeParams, body: UpdateEmployeeRequest },
  response: { 200: UpdateEmployeeResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRECONDITION_FAILED',
    'DUPLICATE_EMPLOYEE_MOBILE',
  ],
  auth: 'employees:manage',
  ifMatch: true,
});
