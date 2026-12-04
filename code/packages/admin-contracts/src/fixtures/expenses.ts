import type { ErrorEnvelope } from '@vp/api-core';

import type {
  CreateExpenseRequest,
  ExpenseBudgetsResponse,
  ExpenseCategoriesResponse,
  ExpenseDetail,
  ExpenseDuplicatesResponse,
  ExpensePhotoResponse,
  ExpenseRow,
  ExpensesOverviewResponse,
  ExpensesResponse,
  MarkExpensePaidRequest,
  SavedExpense,
  UpdateExpenseBudgetsRequest,
} from '../expenses';

/**
 * Example data for the expense endpoints (13 §9), after the product's sample: the Shree Dairy
 * bill to pay later and its "Mark paid". Category colours are placeholders until the category
 * seed lands with the design's colours.
 */

const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

const error = (code: string, message: string, details?: Record<string, unknown>) =>
  ({
    error: { code, message, requestId: REQUEST_ID, ...(details ? { details } : {}) },
  }) satisfies ErrorEnvelope;

const dairyBill = {
  code: 'EXP-0039',
  source: 'manual',
  date: '2026-11-07',
  payee: 'Shree Dairy · 15-day credit',
  categoryId: 1,
  mode: 'upi',
  reference: 'INV-2231',
  note: '',
  enteredBy: { id: 1, name: 'Anil Shah' },
  amountPaise: 980_000,
  status: 'unpaid',
  dueOn: '2026-11-22',
  overdue: false,
  hasPhoto: false,
  photoFileId: null,
  employeeCode: null,
} satisfies ExpenseRow;

const salaryRow = {
  code: 'SAL-00031',
  source: 'payroll',
  date: '2026-11-05',
  payee: 'Pooja Patil · Nov 2026 salary',
  categoryId: 2,
  mode: 'upi',
  reference: 'UPI transfer',
  note: 'Part payment · ₹4,000 balance',
  enteredBy: null,
  amountPaise: 800_000,
  status: 'paid',
  dueOn: null,
  overdue: false,
  hasPhoto: false,
  photoFileId: null,
  employeeCode: 'EMP-003',
} satisfies ExpenseRow;

export const expensesFixtures = {
  /** The duplicate pre-check (#58): a likely duplicate, and none. */
  duplicateFound: { duplicateOf: 'EXP-0021' } satisfies ExpenseDuplicatesResponse,
  duplicateNone: { duplicateOf: null } satisfies ExpenseDuplicatesResponse,
  /** A bill photo upload (#64); send `fileId` as the expense's `photoFileId`. */
  photoUploadResponse: {
    fileId: '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b',
    mimeType: 'image/jpeg',
    sizeBytes: 182_344,
  } satisfies ExpensePhotoResponse,
  categoriesResponse: {
    items: [
      {
        id: 1,
        name: 'Mandi & suppliers',
        groupName: 'Stock purchases',
        color: 'placeholder',
        isPayroll: false,
        isRecoverable: false,
        sortOrder: 1,
      },
      {
        id: 2,
        name: 'Salaries & wages',
        groupName: 'Staff',
        color: 'placeholder',
        isPayroll: true,
        isRecoverable: false,
        sortOrder: 2,
      },
      {
        id: 3,
        name: 'Staff advances',
        groupName: 'Staff',
        color: 'placeholder',
        isPayroll: true,
        isRecoverable: true,
        sortOrder: 3,
      },
    ],
  } satisfies ExpenseCategoriesResponse,

  createBillRequest: {
    payee: 'Shree Dairy · 15-day credit',
    amountPaise: 980_000,
    date: '2026-11-07',
    dueOn: '2026-11-22',
    status: 'unpaid',
    categoryId: 1,
    mode: 'upi',
    reference: 'INV-2231',
  } satisfies CreateExpenseRequest,
  createBillResponse: { ...dairyBill, version: 1_794_000_000_000 } satisfies SavedExpense,

  listResponse: {
    items: [dairyBill, salaryRow],
    summary: { count: 2, paidPaise: 800_000, unpaidPaise: 980_000 },
    nextCursor: null,
  } satisfies ExpensesResponse,

  detailResponse: {
    ...dairyBill,
    expenseDate: '2026-11-07',
    paidOn: null,
    photo: null,
    version: 1_794_000_000_000,
  } satisfies ExpenseDetail,

  markPaidRequest: { paidOn: '2026-11-17', mode: 'upi' } satisfies MarkExpensePaidRequest,
  markPaidResponse: {
    ...dairyBill,
    date: '2026-11-17',
    status: 'paid',
    dueOn: null,
    version: 1_794_900_000_000,
  } satisfies SavedExpense,

  overviewResponse: {
    month: '2026-11',
    kpis: {
      spentPaise: 800_000,
      payments: 1,
      deltaPct: null,
      stockPurchasesPaise: 0,
      stockPurchasesSharePct: 0,
      billsToPay: { totalPaise: 980_000, count: 1, nextDueOn: '2026-11-22' },
      advancesOutstanding: { totalPaise: 100_000, staffCount: 1 },
    },
    budget: {
      spentInBudgetedPaise: 800_000,
      totalBudgetPaise: 17_600_000,
      usedPct: 5,
      rows: [
        {
          categoryId: 2,
          name: 'Salaries & wages',
          color: 'placeholder',
          spentPaise: 800_000,
          budgetPaise: 8_600_000,
          status: 'within',
          pct: 9,
        },
        {
          categoryId: 1,
          name: 'Mandi & suppliers',
          color: 'placeholder',
          spentPaise: 0,
          budgetPaise: 9_000_000,
          status: 'within',
          pct: 0,
        },
        {
          categoryId: 3,
          name: 'Staff advances',
          color: 'placeholder',
          spentPaise: 0,
          budgetPaise: 0,
          status: 'recovered_from_salary',
        },
      ],
    },
    billsToPay: [
      {
        code: 'EXP-0039',
        payee: 'Shree Dairy · 15-day credit',
        categoryId: 1,
        amountPaise: 980_000,
        dueOn: '2026-11-22',
        overdue: false,
      },
    ],
    runningAdvances: [
      {
        employeeCode: 'EMP-003',
        name: 'Pooja Patil',
        balancePaise: 100_000,
        emiPaise: 100_000,
        monthsLeft: 1,
      },
    ],
    lastThreeMonths: [
      {
        month: '2026-09',
        totalPaise: 0,
        byGroup: { stockPurchases: 0, staff: 0, rentUtilities: 0, runningCosts: 0 },
      },
      {
        month: '2026-10',
        totalPaise: 0,
        byGroup: { stockPurchases: 0, staff: 0, rentUtilities: 0, runningCosts: 0 },
      },
      {
        month: '2026-11',
        totalPaise: 800_000,
        byGroup: { stockPurchases: 0, staff: 800_000, rentUtilities: 0, runningCosts: 0 },
      },
    ],
    recent: [salaryRow],
  } satisfies ExpensesOverviewResponse,

  budgetsRequest: {
    items: [{ categoryId: 1, monthlyBudgetPaise: 9_500_000 }],
  } satisfies UpdateExpenseBudgetsRequest,
  budgetsResponse: {
    items: [
      { categoryId: 1, monthlyBudgetPaise: 9_500_000 },
      { categoryId: 2, monthlyBudgetPaise: 8_600_000 },
      { categoryId: 3, monthlyBudgetPaise: 0 },
    ],
    version: 1_794_900_000_000,
  } satisfies ExpenseBudgetsResponse,

  duplicate409: error(
    'POSSIBLE_DUPLICATE_EXPENSE',
    'This looks like EXP-0039, already saved with the same amount and date.',
    { duplicateOf: 'EXP-0039' },
  ),
  payrollCategory400: error(
    'VALIDATION_FAILED',
    'Salaries and advances come in automatically from Employees & salary.',
    {
      fieldErrors: {
        categoryId: 'Salaries and advances come in automatically from Employees & salary.',
      },
    },
  ),
  payrollReadOnly409: error(
    'PAYROLL_ENTRY_READ_ONLY',
    'Salaries and advances come in automatically from Employees & salary.',
  ),
  alreadyPaid409: error('EXPENSE_ALREADY_PAID', 'This bill is already paid.'),
};
