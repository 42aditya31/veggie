import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** What the dashboard reads itself; the rest comes from the other modules' services. */
export function createDashboardRepository() {
  return {
    /** Whether the business date has been closed (a reopened day counts as open). */
    async dayClosed(db: Database, date: string): Promise<boolean> {
      const row = await db
        .selectFrom('finance.day_closes')
        .select('id')
        .where('business_date', '=', date)
        .where('status', '=', 'closed')
        .executeTakeFirst();
      return row !== undefined;
    },

    /** Udhaar paid at the Admin between two business dates. */
    async udhaarReceived(db: Database, from: string, to: string): Promise<number> {
      const row = await db
        .selectFrom('finance.udhaar_receipts')
        .select(sql<number>`coalesce(sum(amount_paise), 0)::bigint`.as('total'))
        .where('business_date', '>=', from)
        .where('business_date', '<=', to)
        .executeTakeFirstOrThrow();
      return row.total;
    },

    /** Σ price and Σ cost of the catalogue (archived products left out), AB-OQ-16. */
    catalogue: (db: Database) =>
      db
        .selectFrom('catalog.products')
        .select([
          sql<number>`coalesce(sum(price_paise), 0)::bigint`.as('price'),
          sql<number>`coalesce(sum(cost_paise), 0)::bigint`.as('cost'),
        ])
        .where('archived_at', 'is', null)
        .executeTakeFirstOrThrow(),

    udhaar: (db: Database) =>
      db
        .selectFrom('customers.customers')
        .select([
          sql<number>`coalesce(sum(udhaar_due_paise), 0)::bigint`.as('outstanding'),
          sql<number>`(count(*) filter (where udhaar_due_paise > 0))::int`.as('customers'),
        ])
        .executeTakeFirstOrThrow(),

    /** Unpaid bills of every date (deleted ones are not in the book). */
    async billsToPay(db: Database): Promise<number> {
      const row = await db
        .selectFrom('finance.expense_book')
        .select(sql<number>`coalesce(sum(amount_paise), 0)::bigint`.as('total'))
        .where('status', '=', 'unpaid')
        .executeTakeFirstOrThrow();
      return row.total;
    },

    async staffAdvances(db: Database): Promise<number> {
      const row = await db
        .selectFrom('staff.employee_balances')
        .select(sql<number>`coalesce(sum(balance_paise), 0)::bigint`.as('total'))
        .executeTakeFirstOrThrow();
      return row.total;
    },

    /** Paid amount per category between two dates, the 6 biggest. */
    expensesByCategory: (db: Database, from: string, to: string) =>
      db
        .selectFrom('finance.expense_book as e')
        .innerJoin('finance.expense_categories as c', 'c.id', 'e.category_id')
        .select([
          'c.id',
          'c.name',
          'c.color',
          sql<number>`coalesce(sum(e.amount_paise), 0)::bigint`.as('paid'),
        ])
        .where('e.status', '=', 'paid')
        .where('e.paid_on', '>=', from)
        .where('e.paid_on', '<=', to)
        .groupBy(['c.id', 'c.name', 'c.color'])
        .orderBy('paid', 'desc')
        .orderBy('c.id')
        .limit(6)
        .execute(),

    /** The day's 5 best products by current line amount, bills not voided. */
    topProducts: (db: Database, date: string) =>
      db
        .selectFrom('sales.bill_current_lines as l')
        .innerJoin('sales.bills as b', 'b.id', 'l.bill_id')
        .innerJoin('catalog.products as p', 'p.id', 'l.product_id')
        .select([
          'p.id',
          'p.name',
          'p.unit',
          sql<number>`coalesce(sum(l.qty_milli), 0)::bigint`.as('qty'),
          sql<number>`coalesce(sum(l.amount_paise), 0)::bigint`.as('amount'),
        ])
        .where('b.business_date', '=', date)
        .where('b.status', '<>', 'voided')
        .groupBy(['p.id', 'p.name', 'p.unit'])
        .orderBy('amount', 'desc')
        .orderBy('p.id')
        .limit(5)
        .execute(),

    /** Sales per IST hour, before 7 counted at 7 and after 20 at 20 (AB-OQ-17). */
    salesByHour: (db: Database, date: string) =>
      db
        .selectFrom('sales.bills')
        .select([
          sql<number>`least(20, greatest(7,
            extract(hour from created_at at time zone 'Asia/Kolkata')::int))`.as('hour'),
          sql<number>`coalesce(sum(total_paise), 0)::bigint`.as('sales'),
        ])
        .where('business_date', '=', date)
        .where('status', '<>', 'voided')
        .groupBy(sql`1`)
        .execute(),
  };
}

export type DashboardRepository = ReturnType<typeof createDashboardRepository>;
