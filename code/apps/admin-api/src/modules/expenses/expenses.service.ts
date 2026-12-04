import { randomUUID } from 'node:crypto';
import type { ReadStream } from 'node:fs';
import type { Readable } from 'node:stream';

import type {
  CreateExpenseRequest,
  ExpenseBudgetsResponse,
  ExpenseCategoriesResponse,
  ExpenseDetail,
  ExpensesExportQuery,
  ExpensesOverviewResponse,
  ExpensesQuery,
  ExpensesResponse,
  MarkExpensePaidRequest,
  SavedExpense,
  UpdateExpenseBudgetsRequest,
  UpdateExpenseRequest,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate } from '@vp/domain';
import { z } from 'zod';

import { EXPENSES_EXPORT_PAGE_SIZE } from '@/config/constants';
import type { PayrollService } from '@/modules/payroll/payroll.service';
import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import {
  EXPENSE_MESSAGES,
  expenseAlreadyPaid,
  fieldInvalid,
  fileTooLarge,
  fileTypeNotAllowed,
  notFound,
  payrollEntryReadOnly,
  possibleDuplicateExpense,
  preconditionFailed,
} from '@/shared/errors';
import { type FileStore, NotAnImageError } from '@/shared/file-store';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { FilesRepository } from '@/shared/repositories/files.repository';
import type { NumberSeriesRepository } from '@/shared/repositories/number-series.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';
import { versionOf } from '@/shared/version';

import { expensesCsvHead, expensesCsvLines } from './expenses.csv';
import { toExpenseDetail, toExpenseRow } from './expenses.mapper';
import type {
  BookFilters,
  BookRow,
  ExpensesRepository,
  ExpenseValues,
} from './expenses.repository';

type ExpenseRecord = NonNullable<Awaited<ReturnType<ExpensesRepository['lockExpense']>>>;

/** `YYYY-MM` plus `months` months. */
function addMonths(month: string, months: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + months;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const daysIn = (month: string): number =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

const dayOf = (month: string, day: number): string =>
  `${month}-${String(Math.min(day, daysIn(month))).padStart(2, '0')}`;

const monthRange = (month: string) => ({ from: dayOf(month, 1), to: dayOf(month, 31) });

/** `part / whole` as a whole percentage, halves away from zero. */
function percent(part: number, whole: number): number {
  const exact = (part / whole) * 100;
  return Math.sign(exact) * Math.round(Math.abs(exact));
}

/** The "Last 3 months" segments by category group [Confirmed]; unknown groups → Running costs. */
const GROUP_KEYS: Readonly<Record<string, 'stockPurchases' | 'staff' | 'rentUtilities'>> = {
  'Stock purchases': 'stockPurchases',
  Staff: 'staff',
  'Rent & utilities': 'rentUtilities',
};
const STOCK_PURCHASES_GROUP = 'Stock purchases';
const RECENT_COUNT = 6;

/** The list cursor: the last row's entry date and code. */
const Cursor = z.object({ d: z.iso.date(), c: z.string().min(1) });
const encodeCursor = (date: string, code: string): string =>
  Buffer.from(JSON.stringify({ d: date, c: code })).toString('base64url');
function decodeCursor(cursor: string): { date: string; code: string } {
  try {
    const { d, c } = Cursor.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
    return { date: d, code: c };
  } catch {
    throw fieldInvalid('cursor', 'Refresh and try again.');
  }
}

/** The stored fields of an expense, for comparison, the audit log and an update. */
const valuesOf = (e: ExpenseRecord): ExpenseValues => ({
  expense_date: e.expense_date,
  category_id: e.category_id,
  payee: e.payee,
  amount_paise: e.amount_paise,
  mode: e.mode,
  reference: e.reference,
  note: e.note,
  status: e.status === 'unpaid' ? 'unpaid' : 'paid',
  due_on: e.due_on,
  paid_on: e.paid_on,
  photo_file_id: e.photo_file_id,
});

const sameValues = (a: ExpenseValues, b: ExpenseValues): boolean =>
  a.expense_date === b.expense_date &&
  a.category_id === b.category_id &&
  a.payee === b.payee &&
  a.amount_paise === b.amount_paise &&
  a.mode === b.mode &&
  a.reference === b.reference &&
  a.note === b.note &&
  a.status === b.status &&
  a.due_on === b.due_on &&
  a.paid_on === b.paid_on &&
  a.photo_file_id === b.photo_file_id;

/** The entry date: "Paid on" for a paid expense, the bill date for an unpaid one. */
const entryDateOf = (v: ExpenseValues): string =>
  v.status === 'paid' ? (v.paid_on ?? v.expense_date) : v.expense_date;

/**
 * #61's date rules: on a paid expense `date` moves "Paid on" (and the bill date when they were
 * the same day); paid → unpaid needs a due date and clears "Paid on"; unpaid → paid is paid on
 * `date`, else on the bill date. A paid expense has no due date.
 */
function editedValues(current: ExpenseValues, input: UpdateExpenseRequest): ExpenseValues {
  const status = input.status ?? current.status;
  const next: ExpenseValues = {
    ...current,
    category_id: input.categoryId ?? current.category_id,
    payee: input.payee ?? current.payee,
    amount_paise: input.amountPaise ?? current.amount_paise,
    mode: input.mode ?? current.mode,
    reference: input.reference ?? current.reference,
    note: input.note ?? current.note,
    photo_file_id: input.photoFileId === undefined ? current.photo_file_id : input.photoFileId,
    status,
  };
  if (status === 'paid') {
    next.due_on = null;
    if (current.status === 'paid') {
      if (input.date !== undefined) {
        if (current.expense_date === current.paid_on) next.expense_date = input.date;
        next.paid_on = input.date;
      }
    } else {
      next.paid_on = input.date ?? current.expense_date;
    }
  } else {
    next.paid_on = null;
    if (input.date !== undefined) next.expense_date = input.date;
    next.due_on = input.dueOn ?? (current.status === 'unpaid' ? current.due_on : null);
  }
  return next;
}

/** An unpaid bill needs a due date on or after its bill date (04 #60 order, 14 CHECK). */
function checkDates(values: ExpenseValues): void {
  if (values.status !== 'unpaid') return;
  if (values.due_on === null) throw fieldInvalid('dueOn', EXPENSE_MESSAGES.dueDate);
  if (values.due_on < values.expense_date) {
    throw fieldInvalid('dueOn', EXPENSE_MESSAGES.dueBeforeDate);
  }
}

/** Expenses & budgets (04 §C.12): the expense book, manual expenses and monthly budgets. */
export function createExpensesService(d: {
  db: Database;
  repo: ExpensesRepository;
  series: NumberSeriesRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
  payroll: PayrollService;
  files: FileStore;
  fileRecords: FilesRepository;
}) {
  const today = (): string => businessDate(d.clock.now());

  function filtersOf(query: ExpensesExportQuery): BookFilters {
    const month = query.month ?? today().slice(0, 7);
    return {
      range: month === 'all' ? null : monthRange(month),
      categoryId: query.categoryId,
      status: query.status,
      q: query.q?.toLowerCase(),
    };
  }

  async function detailOf(db: Database, code: string): Promise<ExpenseDetail> {
    const entry = await d.repo.bookEntry(db, code);
    if (!entry) throw notFound();
    if (entry.source === 'payroll') {
      return toExpenseDetail(entry, today(), { photo: null, version: null });
    }
    const stored = await d.repo.expenseVersion(db, code);
    const file =
      entry.photo_file_id === null ? undefined : await d.fileRecords.find(db, entry.photo_file_id);
    return toExpenseDetail(entry, today(), {
      photo: file
        ? { fileId: file.id, mimeType: file.mime_type, sizeBytes: file.size_bytes }
        : null,
      version: stored ? versionOf(stored.updated_at) : null,
    });
  }

  async function savedOf(db: Database, code: string, updatedAt: Date): Promise<SavedExpense> {
    const entry = await d.repo.bookEntry(db, code);
    if (!entry) throw new Error(`expense ${code} vanished inside its own transaction`);
    return { ...toExpenseRow(entry, today()), version: versionOf(updatedAt) };
  }

  /** A manual expense to change, locked; payroll rows are read-only here. */
  async function lockManual(trx: Database, code: string): Promise<ExpenseRecord> {
    const expense = await d.repo.lockExpense(trx, code);
    if (expense) return expense;
    const entry = await d.repo.bookEntry(trx, code);
    if (entry?.source === 'payroll') throw payrollEntryReadOnly();
    throw notFound();
  }

  async function lockForChange(trx: Database, code: string, ifMatch: number) {
    const expense = await lockManual(trx, code);
    if (versionOf(expense.updated_at) !== ifMatch) {
      throw preconditionFailed(await detailOf(trx, code));
    }
    return expense;
  }

  /** A category the form may use: known, and not filled by payroll. */
  async function checkCategory(db: Database, categoryId: number) {
    const category = await d.repo.category(db, categoryId);
    if (!category) throw fieldInvalid('categoryId', EXPENSE_MESSAGES.unknownCategory);
    if (category.is_payroll) throw fieldInvalid('categoryId', EXPENSE_MESSAGES.payrollCategory);
    return category;
  }

  async function checkDuplicate(
    db: Database,
    values: ExpenseValues,
    excludeCode: string | null,
    confirmed: boolean,
  ): Promise<void> {
    if (confirmed) return;
    const duplicate = await d.repo.duplicateOf(db, {
      payee: values.payee,
      amountPaise: values.amount_paise,
      date: entryDateOf(values),
      excludeCode,
    });
    if (duplicate !== null) throw possibleDuplicateExpense(duplicate);
  }

  /** The photo must exist and be the user's own upload or already this expense's (04 §B.11). */
  async function checkPhoto(
    db: Database,
    actor: AdminActor,
    fileId: string | null,
    expenseCode: string | null,
  ): Promise<void> {
    if (fileId === null) return;
    const file = await d.fileRecords.find(db, fileId);
    if (file?.created_by_user_id === actor.userId) return;
    if (file && expenseCode !== null) {
      const attached = await d.repo.expenseWithFile(db, fileId);
      if (attached?.code === expenseCode) return;
    }
    throw fieldInvalid('photoFileId', EXPENSE_MESSAGES.photo);
  }

  async function recordChange(
    trx: Database,
    actor: AdminActor,
    code: string,
    change: 'created' | 'updated' | 'paid' | 'deleted',
    text: string,
    audit: { action: string; before?: object; after?: object },
  ): Promise<void> {
    await d.outbox.insert(trx, {
      type: 'expense.changed',
      entityType: 'expense',
      entityId: code,
      actorId: actor.userId,
      payload: { expenseCode: code, change },
      activity: { type: 'expense', text },
    });
    await d.audit.insert(trx, {
      actorType: 'admin_user',
      actorId: actor.userId,
      entityType: 'expense',
      entityId: code,
      requestId: actor.requestId,
      ...audit,
    });
  }

  async function budgetsOf(db: Database): Promise<ExpenseBudgetsResponse> {
    const categories = await d.repo.categories(db);
    const budgets = await d.repo.budgets(db);
    const byCategory = new Map(budgets.map((b) => [b.category_id, b.monthly_budget_paise]));
    return {
      items: categories.map((c) => ({
        categoryId: c.id,
        monthlyBudgetPaise: byCategory.get(c.id) ?? 0,
      })),
      version: budgets.reduce((latest, b) => Math.max(latest, versionOf(b.updated_at)), 0),
    };
  }

  return {
    /** #54: every category, in the design's order. */
    async categories(): Promise<ExpenseCategoriesResponse> {
      const rows = await d.repo.categories(d.db);
      return {
        items: rows.map((c) => ({
          id: c.id,
          name: c.name,
          groupName: c.group_name,
          color: c.color,
          isPayroll: c.is_payroll,
          isRecoverable: c.is_recoverable,
          sortOrder: c.sort_order,
        })),
      };
    },

    /** #55: the Overview tab for one month (default: this month). */
    async overview(query: { month?: string | undefined }): Promise<ExpensesOverviewResponse> {
      const now = today();
      const month = query.month ?? now.slice(0, 7);
      const { from, to } = monthRange(month);
      // "vs Oct 1–17": days 1…D of the month before; D = today's day in the current month.
      const previous = addMonths(month, -1);
      const day = month === now.slice(0, 7) ? Number(now.slice(8, 10)) : daysIn(month);
      // One query after another: a connection runs one query at a time (pg 9 refuses more).
      const categories = await d.repo.categories(d.db);
      const budgets = await d.repo.budgets(d.db);
      const spent = await d.repo.spentByCategory(d.db, from, to);
      const before = await d.repo.spentByCategory(d.db, dayOf(previous, 1), dayOf(previous, day));
      const bills = await d.repo.unpaidBills(d.db);
      const running = await d.payroll.running();
      const months = await d.repo.spentByMonthAndGroup(d.db, dayOf(addMonths(month, -2), 1), to);
      const recent = await d.repo.recentPaid(d.db, RECENT_COUNT);

      const spentBy = new Map(spent.map((s) => [s.category_id, s.spent_paise]));
      const budgetBy = new Map(budgets.map((b) => [b.category_id, b.monthly_budget_paise]));
      const spentPaise = spent.reduce((sum, s) => sum + s.spent_paise, 0);
      const beforePaise = before.reduce((sum, s) => sum + s.spent_paise, 0);
      const stockPurchasesPaise = categories
        .filter((c) => c.group_name === STOCK_PURCHASES_GROUP)
        .reduce((sum, c) => sum + (spentBy.get(c.id) ?? 0), 0);

      const rows = categories
        .map((c) => {
          const spentInCategory = spentBy.get(c.id) ?? 0;
          const budgetPaise = budgetBy.get(c.id) ?? 0;
          const base = {
            categoryId: c.id,
            name: c.name,
            color: c.color,
            spentPaise: spentInCategory,
            budgetPaise,
          };
          if (c.is_recoverable) return { ...base, status: 'recovered_from_salary' as const };
          if (budgetPaise === 0) return { ...base, status: 'no_budget' as const };
          if (spentInCategory > budgetPaise) {
            return { ...base, status: 'over' as const, overPaise: spentInCategory - budgetPaise };
          }
          return { ...base, status: 'within' as const, pct: percent(spentInCategory, budgetPaise) };
        })
        .sort((a, b) => b.spentPaise - a.spentPaise);
      const budgeted = rows.filter((r) => r.status === 'over' || r.status === 'within');
      const totalBudgetPaise = budgeted.reduce((sum, r) => sum + r.budgetPaise, 0);
      const spentInBudgetedPaise = budgeted.reduce((sum, r) => sum + r.spentPaise, 0);

      const lastThree = [addMonths(month, -2), addMonths(month, -1), month].map((m) => {
        const byGroup = { stockPurchases: 0, staff: 0, rentUtilities: 0, runningCosts: 0 };
        for (const row of months.filter((r) => r.month === m)) {
          byGroup[GROUP_KEYS[row.group_name ?? ''] ?? 'runningCosts'] += row.spent_paise;
        }
        const totalPaise = Object.values(byGroup).reduce((sum, v) => sum + v, 0);
        return { month: m, totalPaise, byGroup };
      });

      const unpaid = bills.flatMap((b) =>
        b.due_on === null
          ? []
          : [
              {
                code: b.code,
                payee: b.payee,
                categoryId: b.category_id,
                amountPaise: b.amount_paise,
                dueOn: b.due_on,
                overdue: b.due_on < now,
              },
            ],
      );

      return {
        month,
        kpis: {
          spentPaise,
          payments: spent.reduce((sum, s) => sum + s.payments, 0),
          deltaPct: beforePaise > 0 ? percent(spentPaise - beforePaise, beforePaise) : null,
          stockPurchasesPaise,
          stockPurchasesSharePct: spentPaise > 0 ? percent(stockPurchasesPaise, spentPaise) : 0,
          billsToPay: {
            totalPaise: unpaid.reduce((sum, b) => sum + b.amountPaise, 0),
            count: unpaid.length,
            nextDueOn: unpaid.reduce<string | null>(
              (next, b) => (next === null || b.dueOn < next ? b.dueOn : next),
              null,
            ),
          },
          advancesOutstanding: {
            totalPaise: running.kpis.outstandingPaise,
            staffCount: running.kpis.staffWithAdvance,
          },
        },
        budget: {
          spentInBudgetedPaise,
          totalBudgetPaise,
          usedPct: totalBudgetPaise > 0 ? percent(spentInBudgetedPaise, totalBudgetPaise) : 0,
          rows,
        },
        billsToPay: unpaid,
        runningAdvances: running.items.map((item) => ({
          employeeCode: item.employee.code,
          name: item.employee.name,
          balancePaise: item.balancePaise,
          emiPaise: item.emiPaise,
          monthsLeft: item.monthsLeft,
        })),
        lastThreeMonths: lastThree,
        recent: recent.map((row) => toExpenseRow(row, now)),
      };
    },

    /** #56: one page of the expense book plus the summary of everything matching. */
    async list(query: ExpensesQuery): Promise<ExpensesResponse> {
      const filters = filtersOf(query);
      const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
      const rows = await d.repo.bookPage(d.db, filters, query.limit + 1, after);
      const summary = await d.repo.bookSummary(d.db, filters);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      const now = today();
      return {
        items: page.map((row) => toExpenseRow(row, now)),
        summary: {
          count: summary.count,
          paidPaise: summary.paid_paise,
          unpaidPaise: summary.unpaid_paise,
        },
        nextCursor:
          rows.length > query.limit && last ? encodeCursor(last.entry_date, last.code) : null,
      };
    },

    /**
     * #57: every matching row as the design's CSV, in pieces: `body` reads at most 1 000 rows at a
     * time while the file is sent (04 §F.5).
     */
    async exportCsv(
      query: ExpensesExportQuery,
    ): Promise<{ filename: string; count: number; body: AsyncIterable<string> }> {
      const filters = filtersOf(query);
      const { count } = await d.repo.bookSummary(d.db, filters);
      const categories = await d.repo.categories(d.db);
      const names = new Map(categories.map((c) => [c.id, c.name]));
      const monthKey = query.month ?? today().slice(0, 7);
      async function* body(): AsyncIterable<string> {
        yield expensesCsvHead();
        let after: { date: string; code: string } | null = null;
        for (;;) {
          const rows: BookRow[] = await d.repo.bookPage(
            d.db,
            filters,
            EXPENSES_EXPORT_PAGE_SIZE,
            after,
          );
          const last = rows.at(-1);
          if (!last) return;
          yield expensesCsvLines(rows, names);
          after = { date: last.entry_date, code: last.code };
        }
      }
      return { filename: `veggie-point-expenses-${monthKey}.csv`, count, body: body() };
    },

    /** Unpaid bills, earliest due first (the dashboard's attention list, #5). */
    async unpaidBills(): Promise<{ payee: string; amountPaise: number; dueOn: string }[]> {
      const bills = await d.repo.unpaidBills(d.db);
      return bills.flatMap((bill) =>
        bill.due_on === null
          ? []
          : [{ payee: bill.payee, amountPaise: bill.amount_paise, dueOn: bill.due_on }],
      );
    },

    /** #58: the duplicate pre-check of the form. */
    async duplicate(query: {
      payee: string;
      amountPaise: number;
      date: string;
      excludeCode?: string | undefined;
    }): Promise<{ duplicateOf: string | null }> {
      return {
        duplicateOf: await d.repo.duplicateOf(d.db, {
          payee: query.payee,
          amountPaise: query.amountPaise,
          date: query.date,
          excludeCode: query.excludeCode ?? null,
        }),
      };
    },

    /** #59: the form's data; a payroll row comes back read-only. */
    get: (code: string): Promise<ExpenseDetail> => detailOf(d.db, code),

    /** #60: "Save expense" / "Save bill", in 04 #60's order: series → checks → insert. */
    create(actor: AdminActor, input: CreateExpenseRequest): Promise<SavedExpense> {
      const values: ExpenseValues = {
        expense_date: input.date,
        category_id: input.categoryId,
        payee: input.payee,
        amount_paise: input.amountPaise,
        mode: input.mode,
        reference: input.reference ?? '',
        note: input.note ?? '',
        status: input.status,
        due_on: input.status === 'unpaid' ? (input.dueOn ?? null) : null,
        paid_on: input.status === 'paid' ? input.date : null,
        photo_file_id: input.photoFileId ?? null,
      };
      checkDates(values);
      return inTransaction(d.db, async (trx): Promise<SavedExpense> => {
        const category = await checkCategory(trx, values.category_id);
        // The series row lock also keeps two identical saves from both passing the check.
        const code = await d.series.allocate(trx, 'EXP');
        await checkDuplicate(trx, values, null, input.confirmDuplicate === true);
        await checkPhoto(trx, actor, values.photo_file_id, null);
        const row = await d.repo.insertExpense(trx, {
          ...values,
          code,
          entered_by_user_id: actor.userId,
        });
        await recordChange(
          trx,
          actor,
          code,
          'created',
          activityText.expenseAdded(values.amount_paise, category.name),
          { action: 'expense.create', after: values },
        );
        return savedOf(trx, code, row.updated_at);
      });
    },

    /** #61: "Save changes". The same checks as #60 on the result; nothing changed → no write. */
    update(
      actor: AdminActor,
      code: string,
      ifMatch: number,
      input: UpdateExpenseRequest,
    ): Promise<SavedExpense> {
      return inTransaction(d.db, async (trx): Promise<SavedExpense> => {
        const expense = await lockForChange(trx, code, ifMatch);
        const current = valuesOf(expense);
        const next = editedValues(current, input);
        checkDates(next);
        if (next.category_id !== current.category_id) await checkCategory(trx, next.category_id);
        await checkDuplicate(trx, next, code, input.confirmDuplicate === true);
        if (next.photo_file_id !== current.photo_file_id) {
          await checkPhoto(trx, actor, next.photo_file_id, code);
        }
        if (sameValues(current, next)) return savedOf(trx, code, expense.updated_at);
        const row = await d.repo.updateExpense(trx, expense.id, next);
        await recordChange(trx, actor, code, 'updated', activityText.expenseUpdated(code), {
          action: 'expense.update',
          before: current,
          after: next,
        });
        return savedOf(trx, code, row.updated_at);
      });
    },

    /** #62: "Mark paid · ₹X". The bill date stays; the due date goes. */
    markPaid(
      actor: AdminActor,
      code: string,
      ifMatch: number,
      input: MarkExpensePaidRequest,
    ): Promise<SavedExpense> {
      return inTransaction(d.db, async (trx): Promise<SavedExpense> => {
        const expense = await lockForChange(trx, code, ifMatch);
        if (expense.status === 'paid') throw expenseAlreadyPaid();
        const current = valuesOf(expense);
        const next: ExpenseValues = {
          ...current,
          payee: input.payee ?? current.payee,
          amount_paise: input.amountPaise ?? current.amount_paise,
          category_id: input.categoryId ?? current.category_id,
          mode: input.mode,
          reference: input.reference ?? current.reference,
          note: input.note ?? current.note,
          photo_file_id:
            input.photoFileId === undefined ? current.photo_file_id : input.photoFileId,
          status: 'paid',
          paid_on: input.paidOn,
          due_on: null,
        };
        if (next.category_id !== current.category_id) await checkCategory(trx, next.category_id);
        await checkDuplicate(trx, next, code, input.confirmDuplicate === true);
        if (next.photo_file_id !== current.photo_file_id) {
          await checkPhoto(trx, actor, next.photo_file_id, code);
        }
        const row = await d.repo.updateExpense(trx, expense.id, next);
        await recordChange(trx, actor, code, 'paid', activityText.expenseUpdated(code), {
          action: 'expense.mark_paid',
          before: current,
          after: next,
        });
        return savedOf(trx, code, row.updated_at);
      });
    },

    /** #63: the owner's soft delete; the row stays for the audit trail (02 F12). */
    remove(actor: AdminActor, code: string, ifMatch: number): Promise<void> {
      return inTransaction(d.db, async (trx): Promise<void> => {
        const expense = await lockForChange(trx, code, ifMatch);
        await d.repo.softDelete(trx, expense.id, actor.userId);
        await recordChange(trx, actor, code, 'deleted', activityText.expenseDeleted(code), {
          action: 'expense.delete',
          before: { code, ...valuesOf(expense), enteredByUserId: expense.entered_by_user_id },
        });
      });
    },

    /**
     * #65: a bill photo, for anyone with Expenses when an expense (even a deleted one) uses it,
     * else only for the user who uploaded it; otherwise 404, never 403 (04 §E.10).
     */
    async photo(
      actor: AdminActor,
      fileId: string,
    ): Promise<{ stream: ReadStream; mimeType: string; etag: string }> {
      const file = await d.fileRecords.find(d.db, fileId);
      if (!file) throw notFound();
      if (file.created_by_user_id !== actor.userId) {
        const attached = await d.repo.expenseWithFile(d.db, fileId);
        if (!attached) throw notFound();
      }
      const stream = await d.files.read(file.storage_key);
      if (!stream) throw notFound();
      return { stream, mimeType: file.mime_type, etag: file.sha256.toString('hex') };
    },

    /**
     * #64: stores a bill photo (04 §B.11): streamed to `tmp/`, checked by its first bytes,
     * moved to `expense-photos/YYYY/MM/<id>.<ext>`, then recorded. The file IO is outside any
     * transaction; a file whose row cannot be written is removed again.
     */
    async uploadPhoto(
      actor: AdminActor,
      upload: Readable & { truncated: boolean },
    ): Promise<{ fileId: string; mimeType: 'image/jpeg' | 'image/png'; sizeBytes: number }> {
      const image = await d.files.receiveImage(upload).catch((error: unknown) => {
        throw error instanceof NotAnImageError ? fileTypeNotAllowed() : error;
      });
      if (upload.truncated) {
        await d.files.discard(image);
        throw fileTooLarge();
      }
      const fileId = randomUUID();
      const month = today().slice(0, 7).replace('-', '/');
      const storageKey = `expense-photos/${month}/${fileId}.${image.extension}`;
      await d.files.keep(image, storageKey);
      try {
        await d.fileRecords.insert(d.db, {
          id: fileId,
          storageKey,
          mimeType: image.mimeType,
          sizeBytes: image.sizeBytes,
          sha256: image.sha256,
          createdByUserId: actor.userId,
        });
      } catch (error) {
        await d.files.remove(storageKey);
        throw error;
      }
      return { fileId, mimeType: image.mimeType, sizeBytes: image.sizeBytes };
    },

    /** #66: one figure per category; 0 = "no budget". */
    budgets: (): Promise<ExpenseBudgetsResponse> => budgetsOf(d.db),

    /** #67: "Save budgets": only the listed categories change; nothing changed → no write. */
    setBudgets(
      actor: AdminActor,
      input: UpdateExpenseBudgetsRequest,
    ): Promise<ExpenseBudgetsResponse> {
      return inTransaction(d.db, async (trx): Promise<ExpenseBudgetsResponse> => {
        const categories = new Map((await d.repo.categories(trx)).map((c) => [c.id, c]));
        for (const item of input.items) {
          const category = categories.get(item.categoryId);
          if (!category) throw fieldInvalid('items', 'Refresh and try again.');
          if (category.is_recoverable) {
            throw fieldInvalid('items', EXPENSE_MESSAGES.recoverableBudget);
          }
        }
        const items = [...input.items].sort((a, b) => a.categoryId - b.categoryId);
        await d.repo.lockBudgets(
          trx,
          items.map((i) => i.categoryId),
        );
        const stored = new Map(
          (await d.repo.budgets(trx)).map((b) => [b.category_id, b.monthly_budget_paise]),
        );
        const changed = items.filter(
          (i) => (stored.get(i.categoryId) ?? 0) !== i.monthlyBudgetPaise,
        );
        if (changed.length === 0) return budgetsOf(trx);
        for (const item of changed) {
          await d.repo.setBudget(trx, item.categoryId, item.monthlyBudgetPaise, actor.userId);
        }
        await d.outbox.insert(trx, {
          type: 'expense.changed',
          entityType: 'expense',
          entityId: 'budgets',
          actorId: actor.userId,
          payload: { expenseCode: null, change: 'budgets' },
          activity: { type: 'expense', text: activityText.budgetsUpdated() },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'budgets.update',
          entityType: 'expense',
          entityId: 'budgets',
          before: changed.map((i) => ({
            categoryId: i.categoryId,
            monthlyBudgetPaise: stored.get(i.categoryId) ?? 0,
          })),
          after: changed,
          requestId: actor.requestId,
        });
        return budgetsOf(trx);
      });
    },
  };
}

export type ExpensesService = ReturnType<typeof createExpensesService>;
