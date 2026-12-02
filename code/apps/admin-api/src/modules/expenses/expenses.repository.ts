import { ExpenseMode, ExpenseStatus } from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { sql } from 'kysely';
import { z } from 'zod';

/**
 * Expense categories, budgets, manual expenses (14 §4.5) and the expense book view, which adds
 * payroll payments to the manual expenses (04 Z-4).
 */

/** A row of `finance.expense_book`. View columns are typed nullable, so each row is checked. */
const BookRow = z.object({
  code: z.string(),
  source: z.enum(['manual', 'payroll']),
  entry_date: z.string(),
  expense_date: z.string(),
  paid_on: z.string().nullable(),
  due_on: z.string().nullable(),
  category_id: z.number().int(),
  payee: z.string(),
  amount_paise: z.number().int(),
  mode: ExpenseMode,
  reference: z.string(),
  note: z.string(),
  status: ExpenseStatus,
  entered_by_user_id: z.number().int().nullable(),
  entered_by_name: z.string().nullable(),
  photo_file_id: z.string().nullable(),
  employee_code: z.string().nullable(),
});
export type BookRow = z.infer<typeof BookRow>;
const BookRows = z.array(BookRow);

const BOOK_COLUMNS = [
  'b.code',
  'b.source',
  'b.entry_date',
  'b.expense_date',
  'b.paid_on',
  'b.due_on',
  'b.category_id',
  'b.payee',
  'b.amount_paise',
  'b.mode',
  'b.reference',
  'b.note',
  'b.status',
  'b.entered_by_user_id',
  'b.entered_by_name',
  'b.photo_file_id',
  'b.employee_code',
] as const;

/** The "All expenses" filters (#56, #57), already resolved: month bounds, lower-case search. */
export interface BookFilters {
  /** Entry dates from…to (inclusive), or null for every month. */
  range: { from: string; to: string } | null;
  categoryId: number | undefined;
  status: 'paid' | 'unpaid' | undefined;
  /** Lower case; matched as a plain substring, so `%` and `_` mean themselves. */
  q: string | undefined;
}

/** The fields an expense row is written with. */
export interface ExpenseValues {
  expense_date: string;
  category_id: number;
  payee: string;
  amount_paise: number;
  mode: string;
  reference: string;
  note: string;
  status: 'paid' | 'unpaid';
  due_on: string | null;
  paid_on: string | null;
  photo_file_id: string | null;
}

export function createExpensesRepository() {
  /** The expense book with category names, narrowed by the list filters. */
  function filteredBook(db: Database, filters: BookFilters) {
    let query = db
      .selectFrom('finance.expense_book as b')
      .leftJoin('finance.expense_categories as c', 'c.id', 'b.category_id');
    if (filters.range) {
      query = query
        .where('b.entry_date', '>=', filters.range.from)
        .where('b.entry_date', '<=', filters.range.to);
    }
    if (filters.categoryId !== undefined) {
      query = query.where('b.category_id', '=', filters.categoryId);
    }
    if (filters.status !== undefined) query = query.where('b.status', '=', filters.status);
    if (filters.q !== undefined && filters.q !== '') {
      const q = filters.q;
      query = query.where(
        sql<boolean>`(strpos(lower(b.payee), ${q}) > 0 or strpos(lower(coalesce(c.name, '')), ${q}) > 0
          or strpos(lower(b.code), ${q}) > 0 or strpos(lower(b.reference), ${q}) > 0
          or strpos(lower(b.note), ${q}) > 0)`,
      );
    }
    return query;
  }

  return {
    // ---- categories and budgets (04 #54, #66, #67) ----

    categories: (db: Database) =>
      db
        .selectFrom('finance.expense_categories')
        .select(['id', 'name', 'group_name', 'color', 'is_payroll', 'is_recoverable', 'sort_order'])
        .orderBy('sort_order')
        .orderBy('id')
        .execute(),

    budgets: (db: Database) =>
      db
        .selectFrom('finance.expense_budgets')
        .select(['category_id', 'monthly_budget_paise', 'updated_at'])
        .execute(),

    /** Budget rows of the listed categories, locked in category order (04 D.4). */
    async lockBudgets(db: Database, categoryIds: readonly number[]): Promise<void> {
      if (categoryIds.length === 0) return;
      await db
        .selectFrom('finance.expense_budgets')
        .select('category_id')
        .where('category_id', 'in', categoryIds)
        .orderBy('category_id')
        .forUpdate()
        .execute();
    },

    async setBudget(
      db: Database,
      categoryId: number,
      monthlyBudgetPaise: number,
      userId: number,
    ): Promise<void> {
      await db
        .insertInto('finance.expense_budgets')
        .values({
          category_id: categoryId,
          monthly_budget_paise: monthlyBudgetPaise,
          updated_by_user_id: userId,
        })
        .onConflict((oc) =>
          oc.column('category_id').doUpdateSet({
            monthly_budget_paise: monthlyBudgetPaise,
            updated_by_user_id: userId,
          }),
        )
        .execute();
    },

    // ---- the expense book (04 #55–#59) ----

    /** One page, newest entry date first, then code descending (byte order, as the design). */
    async bookPage(
      db: Database,
      filters: BookFilters,
      limit: number,
      after: { date: string; code: string } | null,
    ): Promise<BookRow[]> {
      let query = filteredBook(db, filters).select(BOOK_COLUMNS);
      if (after) {
        query = query.where(
          sql<boolean>`(b.entry_date, b.code collate "C") < (${after.date}::date, ${after.code} collate "C")`,
        );
      }
      const rows = await query
        .orderBy('b.entry_date', 'desc')
        .orderBy(sql`b.code collate "C"`, 'desc')
        .limit(limit)
        .execute();
      return BookRows.parse(rows);
    },

    /** Every row the filters match, for the CSV export (#57). */
    async bookAll(db: Database, filters: BookFilters): Promise<BookRow[]> {
      const rows = await filteredBook(db, filters)
        .select(BOOK_COLUMNS)
        .orderBy('b.entry_date', 'desc')
        .orderBy(sql`b.code collate "C"`, 'desc')
        .execute();
      return BookRows.parse(rows);
    },

    /** "{n} entries · ₹X paid · ₹Y to pay" over everything the filters match (#56). */
    bookSummary: (db: Database, filters: BookFilters) =>
      filteredBook(db, filters)
        .select([
          sql<number>`count(*)::int`.as('count'),
          sql<number>`coalesce(sum(b.amount_paise) filter (where b.status = 'paid'), 0)::bigint`.as(
            'paid_paise',
          ),
          sql<number>`coalesce(sum(b.amount_paise) filter (where b.status = 'unpaid'), 0)::bigint`.as(
            'unpaid_paise',
          ),
        ])
        .executeTakeFirstOrThrow(),

    async bookEntry(db: Database, code: string): Promise<BookRow | undefined> {
      const row = await db
        .selectFrom('finance.expense_book as b')
        .select(BOOK_COLUMNS)
        .where('b.code', '=', code)
        .executeTakeFirst();
      return row === undefined ? undefined : BookRow.parse(row);
    },

    /** Paid entries per category with an entry date in the range (#55 spend and budgets). */
    spentByCategory: (db: Database, from: string, to: string) =>
      db
        .selectFrom('finance.expense_book as b')
        .select([
          'b.category_id',
          sql<number>`sum(b.amount_paise)::bigint`.as('spent_paise'),
          sql<number>`count(*)::int`.as('payments'),
        ])
        .where('b.status', '=', 'paid')
        .where('b.entry_date', '>=', from)
        .where('b.entry_date', '<=', to)
        .groupBy('b.category_id')
        .execute(),

    /** Paid totals per month and category group, for "Last 3 months" (#55). */
    spentByMonthAndGroup: (db: Database, from: string, to: string) =>
      db
        .selectFrom('finance.expense_book as b')
        .leftJoin('finance.expense_categories as c', 'c.id', 'b.category_id')
        .select([
          sql<string>`to_char(b.entry_date, 'YYYY-MM')`.as('month'),
          'c.group_name',
          sql<number>`sum(b.amount_paise)::bigint`.as('spent_paise'),
        ])
        .where('b.status', '=', 'paid')
        .where('b.entry_date', '>=', from)
        .where('b.entry_date', '<=', to)
        .groupBy([sql`to_char(b.entry_date, 'YYYY-MM')`, 'c.group_name'])
        .execute(),

    /** Every unpaid bill, earliest due first. */
    unpaidBills: (db: Database) =>
      db
        .selectFrom('finance.expenses')
        .select(['code', 'payee', 'category_id', 'amount_paise', 'due_on'])
        .where('status', '=', 'unpaid')
        .where('deleted_at', 'is', null)
        .orderBy('due_on')
        .orderBy('code')
        .execute(),

    /** The newest paid entries, manual or payroll. */
    async recentPaid(db: Database, limit: number): Promise<BookRow[]> {
      const rows = await db
        .selectFrom('finance.expense_book as b')
        .select(BOOK_COLUMNS)
        .where('b.status', '=', 'paid')
        .orderBy('b.entry_date', 'desc')
        .orderBy(sql`b.code collate "C"`, 'desc')
        .limit(limit)
        .execute();
      return BookRows.parse(rows);
    },

    // ---- manual expenses (04 #58, #60–#63) ----

    /** Another manual expense with the same payee (any case), amount and entry date. */
    duplicateOf: async (
      db: Database,
      check: { payee: string; amountPaise: number; date: string; excludeCode: string | null },
    ): Promise<string | null> => {
      let query = db
        .selectFrom('finance.expenses')
        .select('code')
        .where(sql<boolean>`lower(payee) = lower(${check.payee})`)
        .where('amount_paise', '=', check.amountPaise)
        .where(
          sql<boolean>`(case when status = 'paid' then paid_on else expense_date end) = ${check.date}::date`,
        )
        .where('deleted_at', 'is', null);
      if (check.excludeCode !== null) query = query.where('code', '<>', check.excludeCode);
      const row = await query.orderBy('code').limit(1).executeTakeFirst();
      return row?.code ?? null;
    },

    /** A manual expense that is not deleted, locked for a change (04 D.4). */
    lockExpense: (db: Database, code: string) =>
      db
        .selectFrom('finance.expenses')
        .selectAll()
        .where('code', '=', code)
        .where('deleted_at', 'is', null)
        .forUpdate()
        .executeTakeFirst(),

    /** The version of a manual expense that is not deleted (#59). */
    expenseVersion: (db: Database, code: string) =>
      db
        .selectFrom('finance.expenses')
        .select('updated_at')
        .where('code', '=', code)
        .where('deleted_at', 'is', null)
        .executeTakeFirst(),

    insertExpense: (
      db: Database,
      values: ExpenseValues & { code: string; entered_by_user_id: number },
    ) =>
      db
        .insertInto('finance.expenses')
        .values(values)
        .returning(['code', 'updated_at'])
        .executeTakeFirstOrThrow(),

    updateExpense: (db: Database, id: number, values: ExpenseValues) =>
      db
        .updateTable('finance.expenses')
        .set(values)
        .where('id', '=', id)
        .returning('updated_at')
        .executeTakeFirstOrThrow(),

    async softDelete(db: Database, id: number, userId: number): Promise<void> {
      await db
        .updateTable('finance.expenses')
        .set({ deleted_at: sql`now()`, deleted_by_user_id: userId })
        .where('id', '=', id)
        .execute();
    },

    category: (db: Database, id: number) =>
      db
        .selectFrom('finance.expense_categories')
        .select(['id', 'name', 'is_payroll', 'is_recoverable'])
        .where('id', '=', id)
        .executeTakeFirst(),

    // ---- bill photos (04 §B.11, §E.10) ----

    /** The expense (deleted or not) a file is attached to, if any. */
    expenseWithFile: (db: Database, fileId: string) =>
      db
        .selectFrom('finance.expenses')
        .select(['code', 'deleted_at'])
        .where('photo_file_id', '=', fileId)
        .limit(1)
        .executeTakeFirst(),
  };
}

export type ExpensesRepository = ReturnType<typeof createExpensesRepository>;
