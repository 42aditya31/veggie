import { BusinessDate, cursorPage, Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, tooLongMessage } from './common';

/**
 * Expenses & budgets endpoints #54–#67 (04 §C.12). Manual expenses are coded EXP-NNNN; payroll
 * rows (salary, bonus, advance: SAL-NNNNN) come from the expense book and are read-only here.
 * Amounts are visible to the Manager on these endpoints (AB-OQ-13).
 */

const Version = z.number().int().nonnegative();
/** A calendar month, `YYYY-MM`. */
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const ExpenseMode = z.enum(['cash', 'upi', 'bank', 'card']);
export const ExpenseStatus = z.enum(['paid', 'unpaid']);

export const ExpenseCategory = z.object({
  id: z.number().int(),
  name: z.string(),
  groupName: z.string(),
  color: z.string(),
  /** Salaries & wages, Staff advances: filled by payroll, not selectable in the form. */
  isPayroll: z.boolean(),
  /** Staff advances: recovered from salary, no budget. */
  isRecoverable: z.boolean(),
  sortOrder: z.number().int(),
});
export const ExpenseCategoriesResponse = z.object({ items: z.array(ExpenseCategory) });
export type ExpenseCategoriesResponse = z.infer<typeof ExpenseCategoriesResponse>;

/** One entry of the expense book: a manual expense or a payroll payment (04 §C.12 ExpenseRow). */
export const ExpenseRow = z.object({
  code: z.string(),
  source: z.enum(['manual', 'payroll']),
  /** The entry date: "Paid on" for a paid entry, the bill date for an unpaid bill. */
  date: BusinessDate,
  payee: z.string(),
  categoryId: z.number().int(),
  mode: ExpenseMode,
  reference: z.string(),
  note: z.string(),
  /** Null for payroll rows (the FE shows "Payroll"). */
  enteredBy: z.object({ id: z.number().int(), name: z.string() }).nullable(),
  amountPaise: Paise,
  status: ExpenseStatus,
  dueOn: BusinessDate.nullable(),
  /** Unpaid and due before today; computed, never stored. */
  overdue: z.boolean(),
  hasPhoto: z.boolean(),
  photoFileId: z.uuid().nullable(),
  /** The employee of a payroll row: the FE opens the employee drawer. */
  employeeCode: z.string().nullable(),
});
export type ExpenseRow = z.infer<typeof ExpenseRow>;

/** A saved manual expense (#60–#62): the row and its version (`ETag`). */
export const SavedExpense = ExpenseRow.extend({ version: Version });
export type SavedExpense = z.infer<typeof SavedExpense>;

/** #59: the expense form's data. Payroll rows have no photo and no version. */
export const ExpenseDetail = ExpenseRow.extend({
  expenseDate: BusinessDate,
  paidOn: BusinessDate.nullable(),
  photo: z
    .object({
      fileId: z.uuid(),
      mimeType: z.string(),
      sizeBytes: z.number().int(),
    })
    .nullable(),
  version: Version.nullable(),
});
export type ExpenseDetail = z.infer<typeof ExpenseDetail>;

/** `412 PRECONDITION_FAILED` details for #61–#63: the expense as it is now. */
export const ExpenseConflictDetails = z.object({ current: ExpenseDetail });

export const ExpenseCodeParams = z.object({ code: z.string().min(1).max(20) });

export const ExpensesOverviewQuery = z.object({
  /** Default: the current month. */
  month: Month.optional(),
});

const BudgetRowStatus = z.enum(['recovered_from_salary', 'no_budget', 'over', 'within']);

export const ExpensesOverviewResponse = z.object({
  month: Month,
  kpis: z.object({
    spentPaise: Paise,
    payments: z.number().int(),
    /** vs days 1…D of the month before (D = today's day in the current month); null without a base. */
    deltaPct: z.number().int().nullable(),
    stockPurchasesPaise: Paise,
    stockPurchasesSharePct: z.number().int(),
    /** Every unpaid bill, any month. */
    billsToPay: z.object({
      totalPaise: Paise,
      count: z.number().int(),
      nextDueOn: BusinessDate.nullable(),
    }),
    advancesOutstanding: z.object({ totalPaise: Paise, staffCount: z.number().int() }),
  }),
  budget: z.object({
    spentInBudgetedPaise: Paise,
    totalBudgetPaise: Paise,
    usedPct: z.number().int(),
    /** Every category, highest spend first. */
    rows: z.array(
      z.object({
        categoryId: z.number().int(),
        name: z.string(),
        color: z.string(),
        spentPaise: Paise,
        budgetPaise: Paise,
        status: BudgetRowStatus,
        overPaise: Paise.optional(),
        pct: z.number().int().optional(),
      }),
    ),
  }),
  /** Unpaid bills, earliest due first. */
  billsToPay: z.array(
    z.object({
      code: z.string(),
      payee: z.string(),
      categoryId: z.number().int(),
      amountPaise: Paise,
      dueOn: BusinessDate,
      overdue: z.boolean(),
    }),
  ),
  runningAdvances: z.array(
    z.object({
      employeeCode: z.string(),
      name: z.string(),
      balancePaise: Paise,
      emiPaise: Paise,
      monthsLeft: z.number().int().nullable(),
    }),
  ),
  /** The month and the two before it, oldest first; paid entries by category group. */
  lastThreeMonths: z.array(
    z.object({
      month: Month,
      totalPaise: Paise,
      byGroup: z.object({
        stockPurchases: Paise,
        staff: Paise,
        rentUtilities: Paise,
        runningCosts: Paise,
      }),
    }),
  ),
  /** The newest 6 paid entries. */
  recent: z.array(ExpenseRow),
});
export type ExpensesOverviewResponse = z.infer<typeof ExpensesOverviewResponse>;

/** The "All expenses" filters (#56), also used by the CSV export (#57). */
const ExpenseFilters = z.object({
  /** `YYYY-MM` or `all`; default the current month. Matches the entry date. */
  month: z.union([Month, z.literal('all')]).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  status: ExpenseStatus.optional(),
  /** Part of the payee, category name, code, reference or note, any case. */
  q: z.string().trim().max(80).optional(),
});

export const ExpensesQuery = ExpenseFilters.extend({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
  /** Newest first, then by code, descending: the only order [Confirmed]. */
  sort: z.literal('-date').default('-date'),
});
export type ExpensesQuery = z.infer<typeof ExpensesQuery>;
export const ExpensesExportQuery = ExpenseFilters;
export type ExpensesExportQuery = z.infer<typeof ExpensesExportQuery>;

export const ExpensesResponse = cursorPage(ExpenseRow).extend({
  /** Over every row the filters match, not just this page. */
  summary: z.object({ count: z.number().int(), paidPaise: Paise, unpaidPaise: Paise }),
});
export type ExpensesResponse = z.infer<typeof ExpensesResponse>;

/** #58: same payee (any case), amount and date as another manual expense? */
export const ExpenseDuplicatesQuery = z.object({
  payee: z.string().trim().min(1).max(120),
  amountPaise: z.coerce.number().int().positive(),
  date: BusinessDate,
  /** The expense being edited, which is never its own duplicate. */
  excludeCode: z.string().min(1).max(20).optional(),
});
export const ExpenseDuplicatesResponse = z.object({ duplicateOf: z.string().nullable() });
export type ExpenseDuplicatesResponse = z.infer<typeof ExpenseDuplicatesResponse>;

const PAYEE_MESSAGE = 'Enter who was paid or what it was for.';
const AMOUNT_MESSAGE = 'Enter the amount.';
const DATE_MESSAGE = 'Pick the date.';
const DUE_DATE_MESSAGE = 'Pick the due date.';
const DUE_BEFORE_DATE_MESSAGE = 'The due date can’t be before the bill date.';
const CATEGORY_MESSAGE = 'Pick a category.';
const PHOTO_MESSAGE = 'Pick the photo again.';

/** Up to ₹1,00,00,000, a sanity cap [Decision]. */
const MAX_EXPENSE_PAISE = 1_000_000_000;

const payee = freeText(1, 120, PAYEE_MESSAGE, tooLongMessage(120));
const amountPaise = z
  .number({ error: AMOUNT_MESSAGE })
  .int(AMOUNT_MESSAGE)
  .positive(AMOUNT_MESSAGE)
  .max(MAX_EXPENSE_PAISE, AMOUNT_MESSAGE);
const categoryId = z
  .number({ error: CATEGORY_MESSAGE })
  .int(CATEGORY_MESSAGE)
  .positive(CATEGORY_MESSAGE);
const reference = freeText(0, 80, tooLongMessage(80));
const note = freeText(0, 300, tooLongMessage(300));
const photoFileId = z.uuid({ error: PHOTO_MESSAGE });

/**
 * "Add expense" (#60): fields in the form's validation order, so the first failure is the one
 * the form shows. `dueOn` is for a bill to pay later and is ignored on a paid expense.
 */
export const CreateExpenseRequest = z
  .object({
    payee,
    amountPaise,
    date: z.iso.date({ error: DATE_MESSAGE }),
    dueOn: z.iso.date({ error: DUE_DATE_MESSAGE }).optional(),
    status: ExpenseStatus,
    categoryId,
    mode: ExpenseMode,
    reference: reference.optional(),
    note: note.optional(),
    photoFileId: photoFileId.optional(),
    /** Save although it looks like another expense (13; the v1 FE never sends it). */
    confirmDuplicate: z.boolean().optional(),
  })
  .superRefine((body, ctx) => {
    if (body.status !== 'unpaid') return;
    if (body.dueOn === undefined) {
      ctx.addIssue({ code: 'custom', path: ['dueOn'], message: DUE_DATE_MESSAGE });
    } else if (body.dueOn < body.date) {
      ctx.addIssue({ code: 'custom', path: ['dueOn'], message: DUE_BEFORE_DATE_MESSAGE });
    }
  });
export type CreateExpenseRequest = z.infer<typeof CreateExpenseRequest>;

/**
 * "Save changes" (#61): any field of #60. `photoFileId: null` removes the photo. Rules that need
 * the stored expense (a due date for an unpaid bill, due ≥ bill date) are checked on the result.
 */
export const UpdateExpenseRequest = z.object({
  payee: payee.optional(),
  amountPaise: amountPaise.optional(),
  date: z.iso.date({ error: DATE_MESSAGE }).optional(),
  dueOn: z.iso.date({ error: DUE_DATE_MESSAGE }).optional(),
  status: ExpenseStatus.optional(),
  categoryId: categoryId.optional(),
  mode: ExpenseMode.optional(),
  reference: reference.optional(),
  note: note.optional(),
  photoFileId: photoFileId.nullable().optional(),
  confirmDuplicate: z.boolean().optional(),
});
export type UpdateExpenseRequest = z.infer<typeof UpdateExpenseRequest>;

/** "Mark paid · ₹X" (#62): the pay-mode form may still edit fields. */
export const MarkExpensePaidRequest = z.object({
  payee: payee.optional(),
  amountPaise: amountPaise.optional(),
  paidOn: z.iso.date({ error: DATE_MESSAGE }),
  mode: ExpenseMode,
  categoryId: categoryId.optional(),
  reference: reference.optional(),
  note: note.optional(),
  photoFileId: photoFileId.nullable().optional(),
  confirmDuplicate: z.boolean().optional(),
});
export type MarkExpensePaidRequest = z.infer<typeof MarkExpensePaidRequest>;

export const ExpensePhotoResponse = z.object({
  fileId: z.uuid(),
  mimeType: z.enum(['image/jpeg', 'image/png']),
  sizeBytes: z.number().int(),
});
export type ExpensePhotoResponse = z.infer<typeof ExpensePhotoResponse>;
export const ExpensePhotoParams = z.object({ fileId: z.uuid() });

export const ExpenseBudgetsResponse = z.object({
  /** One figure per category for every month; 0 = "no budget". */
  items: z.array(z.object({ categoryId: z.number().int(), monthlyBudgetPaise: Paise })),
  version: Version,
});
export type ExpenseBudgetsResponse = z.infer<typeof ExpenseBudgetsResponse>;

const BUDGET_MESSAGE = 'Enter a budget of ₹0 or more.';

/** "Save budgets" (#67): only the listed categories change. */
export const UpdateExpenseBudgetsRequest = z.object({
  items: z
    .array(
      z.object({
        categoryId,
        monthlyBudgetPaise: z
          .number({ error: BUDGET_MESSAGE })
          .int(BUDGET_MESSAGE)
          .nonnegative(BUDGET_MESSAGE)
          .max(MAX_EXPENSE_PAISE, BUDGET_MESSAGE),
      }),
    )
    .max(50)
    .refine(
      (items) => new Set(items.map((i) => i.categoryId)).size === items.length,
      'Refresh and try again.',
    ),
});
export type UpdateExpenseBudgetsRequest = z.infer<typeof UpdateExpenseBudgetsRequest>;

export const listExpenseCategories = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/expense-categories`,
  response: { 200: ExpenseCategoriesResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'expenses:view',
});

export const getExpensesOverview = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/expenses/overview`,
  request: { query: ExpensesOverviewQuery },
  response: { 200: ExpensesOverviewResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'expenses:view',
});

export const listExpenses = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/expenses`,
  request: { query: ExpensesQuery },
  response: { 200: ExpensesResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'expenses:view',
});

/**
 * #57: `text/csv; charset=utf-8` with a UTF-8 BOM, `Content-Disposition: attachment;
 * filename="veggie-point-expenses-{YYYY-MM|all}.csv"` and `X-Total-Count`. The body is the file.
 */
export const exportExpensesCsv = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/expenses/export.csv`,
  request: { query: ExpensesExportQuery },
  response: { 200: z.string() },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'RATE_LIMITED'],
  auth: 'expenses:export',
});

export const findExpenseDuplicate = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/expenses/duplicates`,
  request: { query: ExpenseDuplicatesQuery },
  response: { 200: ExpenseDuplicatesResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'expenses:write',
});

export const getExpense = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/expenses/{code}`,
  request: { params: ExpenseCodeParams },
  response: { 200: ExpenseDetail },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'expenses:view',
});

export const createExpense = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/expenses`,
  request: { body: CreateExpenseRequest },
  response: { 201: SavedExpense },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'POSSIBLE_DUPLICATE_EXPENSE',
    'IDEMPOTENCY_KEY_REUSED',
  ],
  auth: 'expenses:write',
  idempotency: 'header',
});

export const updateExpense = defineAdminEndpoint({
  method: 'PATCH',
  path: `${ADMIN_API_PREFIX}/expenses/{code}`,
  request: { params: ExpenseCodeParams, body: UpdateExpenseRequest },
  response: { 200: SavedExpense },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRECONDITION_FAILED',
    'POSSIBLE_DUPLICATE_EXPENSE',
    'PAYROLL_ENTRY_READ_ONLY',
  ],
  auth: 'expenses:write',
  ifMatch: true,
});

export const markExpensePaid = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/expenses/{code}/mark-paid`,
  request: { params: ExpenseCodeParams, body: MarkExpensePaidRequest },
  response: { 200: SavedExpense },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRECONDITION_FAILED',
    'POSSIBLE_DUPLICATE_EXPENSE',
    'PAYROLL_ENTRY_READ_ONLY',
    'EXPENSE_ALREADY_PAID',
    'IDEMPOTENCY_KEY_REUSED',
  ],
  auth: 'expenses:write',
  ifMatch: true,
  idempotency: 'header',
});

export const deleteExpense = defineAdminEndpoint({
  method: 'DELETE',
  path: `${ADMIN_API_PREFIX}/expenses/{code}`,
  request: { params: ExpenseCodeParams },
  response: { 204: z.undefined() },
  errors: [
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRECONDITION_FAILED',
    'PAYROLL_ENTRY_READ_ONLY',
  ],
  auth: 'expenses:delete',
  ifMatch: true,
});

/** #64: `multipart/form-data` with one field `photo`, JPG or PNG, up to 5 MB (04 §B.11). */
export const uploadExpensePhoto = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/expense-photos`,
  response: { 201: ExpensePhotoResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'FILE_TOO_LARGE',
    'FILE_TYPE_NOT_ALLOWED',
    'RATE_LIMITED',
  ],
  auth: 'expenses:write',
});

/** #65: the photo's bytes with its stored `Content-Type` (04 §B.11, §E.10). */
export const getExpensePhoto = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/expense-photos/{fileId}`,
  request: { params: ExpensePhotoParams },
  response: { 200: z.unknown() },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'expenses:view',
});

export const getExpenseBudgets = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/expense-budgets`,
  response: { 200: ExpenseBudgetsResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'expenses:view',
});

export const updateExpenseBudgets = defineAdminEndpoint({
  method: 'PUT',
  path: `${ADMIN_API_PREFIX}/expense-budgets`,
  request: { body: UpdateExpenseBudgetsRequest },
  response: { 200: ExpenseBudgetsResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'budgets:edit',
});
