import type { ErrorEnvelope } from '@vp/api-core';

import type {
  AddEmployeeRequest,
  AddEmployeeResponse,
  EmployeeDetail,
  EmployeeRow,
  EmployeesResponse,
  UpdateEmployeeRequest,
  UpdateEmployeeResponse,
} from '../employees';

/**
 * Example data for the Employees endpoints (13 §9): Pooja from the design's QA anchor E8
 * (₹13,000 salary, ₹8,000 paid, ₹1,000 recovery planned, ₹4,000 left), as the owner sees her
 * and as the Manager sees her (amounts left out).
 */

const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

const pooja = {
  code: 'EMP-003',
  name: 'Pooja Patil',
  designation: 'Cashier',
  shiftText: '9 AM – 6 PM',
  joinedOn: '2025-06-01',
  monthlySalaryPaise: 1_300_000,
  mobile: '9820033444',
  status: 'active',
  pay: { status: 'partial', leftPaise: 400_000, lastSalaryPaidOn: '2026-11-05' },
  posLogin: { cashierCode: 'CSH-002', role: 'cashier', active: true },
  version: 1_796_025_600_000,
} satisfies EmployeeRow;

const { monthlySalaryPaise: _salary, ...poojaWithoutSalary } = pooja;
const poojaForManager = {
  ...poojaWithoutSalary,
  pay: { status: 'partial', lastSalaryPaidOn: '2026-11-05' },
} satisfies EmployeeRow;

const poojaDetail = {
  ...pooja,
  details: {
    email: '',
    address: '',
    emergencyContact: '',
    idProofMasked: 'Aadhaar •••• 4521',
    salaryAccountMasked: 'HDFC •••• 2207',
    paysCashOnly: false,
    weeklyOff: 'Sunday',
    leavesThisMonth: 1,
  },
  stats: {
    salaryPaidThisYearPaise: 12_800_000,
    salaryPaymentsCount: 11,
    advanceBalancePaise: 200_000,
    advanceEmiPaise: 100_000,
  },
  salaryCard: {
    payMonth: '2026-11-01',
    dueOn: '2026-12-05',
    grossPaise: 1_300_000,
    recoveryPaise: 100_000,
    recoveryBooked: false,
    duePaise: 1_200_000,
    paidPaise: 800_000,
    leftPaise: 400_000,
    status: 'partial',
  },
  payments: [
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
} satisfies EmployeeDetail;

const error = (code: string, message: string, details?: Record<string, unknown>) =>
  ({
    error: { code, message, requestId: REQUEST_ID, ...(details ? { details } : {}) },
  }) satisfies ErrorEnvelope;

export const employeesFixtures = {
  /** GET /employees as the owner. */
  list: {
    items: [pooja],
    summary: {
      activeCount: 1,
      inactiveCount: 0,
      withPosLogin: 1,
      monthlyPayrollPaise: 1_300_000,
      paidCount: 0,
      stillToPayPaise: 400_000,
      stillToPayCount: 1,
      chipCounts: { all: 1, paid: 0, partial: 1, pending: 0 },
      payPeriod: { month: '2026-11-01', dueOn: '2026-12-05' },
      nextEmployeeCode: 'EMP-007',
    },
  } satisfies EmployeesResponse,
  /** The same row as the Manager receives it: no salary figures. */
  rowForManager: poojaForManager,
  detail: poojaDetail,
  addRequest: {
    name: 'Imran Shaikh',
    mobile: '9820044555',
    monthlySalaryPaise: 1_200_000,
    joinedOn: '2026-12-01',
    designation: 'cashier',
    createPosLogin: true,
  } satisfies AddEmployeeRequest,
  addResponse: {
    employee: {
      ...pooja,
      code: 'EMP-007',
      name: 'Imran Shaikh',
      joinedOn: '2026-12-01',
      monthlySalaryPaise: 1_200_000,
      mobile: '9820044555',
      pay: { status: 'pending', leftPaise: 1_200_000, lastSalaryPaidOn: null },
      posLogin: { cashierCode: 'CSH-005', role: 'cashier', active: true },
    },
    posLogin: { cashierCode: 'CSH-005', role: 'cashier', pin: '4827' },
  } satisfies AddEmployeeResponse,
  updateRequest: { monthlySalaryPaise: 1_400_000 } satisfies UpdateEmployeeRequest,
  updateResponse: {
    employee: { ...pooja, monthlySalaryPaise: 1_400_000 },
    cashierDisabled: false,
  } satisfies UpdateEmployeeResponse,
  duplicateMobileOnAdd: error(
    'DUPLICATE_EMPLOYEE_MOBILE',
    'This mobile number is already on the staff list.',
  ),
  duplicateMobileOnEdit: error(
    'DUPLICATE_EMPLOYEE_MOBILE',
    'This mobile number belongs to another employee.',
  ),
  duplicateCashierName: error(
    'DUPLICATE_CASHIER_NAME',
    'An active cashier with this name already exists.',
  ),
  preconditionFailed: error('PRECONDITION_FAILED', 'Updated elsewhere. Showing the latest.', {
    current: poojaDetail,
  }),
};
