import type { Database } from '@vp/database';
import { sql } from 'kysely';

/**
 * Day-by-day figures the Dashboard and Reports share (04 §C.2, §C.9). Sales = billed value of
 * bills not voided, by business date (OD-31); expenses paid = `finance.expense_book` paid rows by
 * `paid_on` (recoveries are not in the book); payments per mode from `sales.daily_mode_totals`.
 */
export function createSalesFiguresRepository() {
  return {
    salesByDay: (db: Database, from: string, to: string) =>
      db
        .selectFrom('sales.bills')
        .select([
          'business_date',
          sql<number>`count(*)::int`.as('bills'),
          sql<number>`coalesce(sum(total_paise), 0)::bigint`.as('sales'),
        ])
        .where('business_date', '>=', from)
        .where('business_date', '<=', to)
        .where('status', '<>', 'voided')
        .groupBy('business_date')
        .execute(),

    expensesPaidByDay: (db: Database, from: string, to: string) =>
      db
        .selectFrom('finance.expense_book')
        .select([
          sql<string>`paid_on`.as('paid_on'),
          sql<number>`count(*)::int`.as('payments'),
          sql<number>`coalesce(sum(amount_paise), 0)::bigint`.as('paid'),
        ])
        .where('status', '=', 'paid')
        .where('paid_on', '>=', from)
        .where('paid_on', '<=', to)
        .groupBy('paid_on')
        .execute(),

    /** Sales, collections and refunds per day and mode, every counter together. */
    modesByDay: (db: Database, from: string, to: string) =>
      db
        .selectFrom('sales.daily_mode_totals')
        .select([
          sql<string>`business_date`.as('business_date'),
          sql<string>`mode`.as('mode'),
          sql<number>`coalesce(sum(sale_paise), 0)::bigint`.as('sale'),
          sql<number>`coalesce(sum(net_paise), 0)::bigint`.as('net'),
        ])
        .where('business_date', '>=', from)
        .where('business_date', '<=', to)
        .groupBy(['business_date', 'mode'])
        .execute(),
  };
}

export type SalesFiguresRepository = ReturnType<typeof createSalesFiguresRepository>;

/** Adds up rows of a figures query over every day. */
export const total = <T>(rows: readonly T[], pick: (row: T) => number): number =>
  rows.reduce((sum, row) => sum + pick(row), 0);
