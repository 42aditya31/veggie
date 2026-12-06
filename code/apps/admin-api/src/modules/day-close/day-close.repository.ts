import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** A close as stored, with the names of who approved and reopened it. */
const CLOSE_COLUMNS = [
  'd.id',
  'd.business_date',
  'd.status',
  'd.opening_float_paise',
  'd.expected_cash_paise',
  'd.counted_cash_paise',
  'd.denominations',
  'd.difference_paise',
  'd.difference_reason',
  'd.upi_total_paise',
  'd.approved_by_user_id',
  'd.approved_at',
  'd.reopened_by_user_id',
  'd.reopened_at',
  'd.reopen_reason',
  'd.updated_at',
] as const;

/** The figures of a new or repeated close (#37). */
export interface CloseFigures {
  openingFloatPaise: number;
  expectedCashPaise: number;
  countedCashPaise: number;
  denominations: Record<string, number>;
  differencePaise: number;
  /** The label the table keeps ('Wrong change given', …). */
  differenceReason: string | null;
  upiTotalPaise: number;
  userId: number;
  at: Date;
}

const columnsOf = (f: CloseFigures) => ({
  opening_float_paise: f.openingFloatPaise,
  expected_cash_paise: f.expectedCashPaise,
  counted_cash_paise: f.countedCashPaise,
  denominations: JSON.stringify(f.denominations),
  difference_paise: f.differencePaise,
  difference_reason: f.differenceReason,
  upi_total_paise: f.upiTotalPaise,
  status: 'closed',
  approved_by_user_id: f.userId,
  approved_at: f.at,
});

/** Day closes and the day's money from the POS payments (14 §4.5, 04 §C.8). */
export function createDayCloseRepository() {
  return {
    /** The record of a business date, locked for a change. */
    lock: (db: Database, date: string) =>
      db
        .selectFrom('finance.day_closes')
        .select(['id', 'status'])
        .where('business_date', '=', date)
        .forUpdate()
        .executeTakeFirst(),

    find: (db: Database, date: string) =>
      db
        .selectFrom('finance.day_closes as d')
        .innerJoin('platform.admin_users as a', 'a.id', 'd.approved_by_user_id')
        .leftJoin('platform.admin_users as r', 'r.id', 'd.reopened_by_user_id')
        .select(CLOSE_COLUMNS)
        .select(['a.name as approved_by_name', 'r.name as reopened_by_name'])
        .where('d.business_date', '=', date)
        .executeTakeFirst(),

    /** The opening float of the latest close before `date`, if any. */
    async previousFloat(db: Database, date: string): Promise<number | undefined> {
      const row = await db
        .selectFrom('finance.day_closes')
        .select('opening_float_paise')
        .where('business_date', '<', date)
        .orderBy('business_date', 'desc')
        .limit(1)
        .executeTakeFirst();
      return row?.opening_float_paise;
    },

    /** Sales, collections and refunds of every counter on `date`, per mode (`daily_mode_totals`). */
    modeTotals: (db: Database, date: string) =>
      db
        .selectFrom('sales.daily_mode_totals')
        .select([
          'mode',
          sql<number>`coalesce(sum(sale_paise), 0)::bigint`.as('sale'),
          sql<number>`coalesce(sum(collect_paise), 0)::bigint`.as('collect'),
          sql<number>`coalesce(sum(refund_paise), 0)::bigint`.as('refund'),
        ])
        .where('business_date', '=', date)
        .groupBy('mode')
        .execute(),

    /** Udhaar paid in cash at the Admin on `date`. */
    async udhaarCash(db: Database, date: string): Promise<number> {
      const row = await db
        .selectFrom('finance.udhaar_receipts')
        .select(sql<number>`coalesce(sum(amount_paise), 0)::bigint`.as('total'))
        .where('business_date', '=', date)
        .where('mode', '=', 'cash')
        .executeTakeFirstOrThrow();
      return row.total;
    },

    /** UPI money in (sales and collections) on `date`, newest first. */
    upiReceipts: (db: Database, date: string, limit: number) =>
      db
        .selectFrom('sales.bill_payments as p')
        .innerJoin('sales.bills as b', 'b.id', 'p.bill_id')
        .select(['b.bill_no', 'p.created_at', 'p.amount_paise', 'p.direction'])
        .where('p.business_date', '=', date)
        .where('p.mode', '=', 'upi')
        .where('p.direction', 'in', ['sale', 'collect'])
        .orderBy('p.created_at', 'desc')
        .orderBy('p.id', 'desc')
        .limit(limit)
        .execute(),

    /** Count and total of every UPI receipt on `date` (not only the listed ones). */
    upiReceiptTotals: (db: Database, date: string) =>
      db
        .selectFrom('sales.bill_payments')
        .select([
          sql<number>`count(*)::int`.as('count'),
          sql<number>`coalesce(sum(amount_paise), 0)::bigint`.as('total'),
        ])
        .where('business_date', '=', date)
        .where('mode', '=', 'upi')
        .where('direction', 'in', ['sale', 'collect'])
        .executeTakeFirstOrThrow(),

    async upiId(db: Database): Promise<string> {
      const row = await db
        .selectFrom('platform.store_settings')
        .select('upi_id')
        .where('id', '=', 1)
        .executeTakeFirstOrThrow();
      return row.upi_id;
    },

    async insert(db: Database, date: string, figures: CloseFigures): Promise<void> {
      await db
        .insertInto('finance.day_closes')
        .values({ business_date: date, ...columnsOf(figures) })
        .execute();
    },

    /** Closes a reopened day again; the reopen fields stay as history. */
    async close(db: Database, id: number, figures: CloseFigures): Promise<void> {
      await db
        .updateTable('finance.day_closes')
        .set(columnsOf(figures))
        .where('id', '=', id)
        .execute();
    },

    async reopen(
      db: Database,
      id: number,
      change: { userId: number; at: Date; reason: string | null },
    ): Promise<void> {
      await db
        .updateTable('finance.day_closes')
        .set({
          status: 'reopened',
          reopened_by_user_id: change.userId,
          reopened_at: change.at,
          reopen_reason: change.reason,
        })
        .where('id', '=', id)
        .execute();
    },
  };
}

export type DayCloseRepository = ReturnType<typeof createDayCloseRepository>;
export type StoredClose = NonNullable<Awaited<ReturnType<DayCloseRepository['find']>>>;
