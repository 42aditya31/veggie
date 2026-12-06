import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** How the directory can be searched, filtered and ordered (04 #26). */
export interface CustomerFilter {
  /** Digits of the mobile, or part of the name. */
  search: { mobile: string } | { name: string } | null;
  udhaarOnly: boolean;
}

export type CustomerSort = '-lastSeenAt' | '-udhaarDue' | 'name';

/** Where the next page starts: the last row's sort value and id. */
export type CustomerAfter = { sort: CustomerSort; value: string | number; id: number } | null;

/** Everything a customer row shows; spend counts bills not voided. */
const ROW = [
  'c.id',
  'c.name',
  'c.mobile',
  'c.pincode',
  'c.tags',
  'c.visits',
  'c.last_seen_at',
  'c.udhaar_due_paise',
  'c.udhaar_limit_paise',
  sql<number>`coalesce((select sum(b.total_paise) from sales.bills b
    where b.customer_id = c.id and b.status <> 'voided'), 0)::bigint`.as('spend_paise'),
] as const;

const filtered = (db: Database, f: CustomerFilter) => {
  let query = db.selectFrom('customers.customers as c');
  if (f.udhaarOnly) query = query.where(sql<boolean>`'Udhaar' = any(c.tags)`);
  if (f.search !== null) {
    query =
      'mobile' in f.search
        ? query.where(sql<boolean>`strpos(c.mobile, ${f.search.mobile}) > 0`)
        : query.where(sql<boolean>`strpos(lower(c.name), lower(${f.search.name})) > 0`);
  }
  return query;
};

/** Customers, their udhaar ledger and their bills (14 §4.6, 04 §C.6). */
export function createCustomersRepository() {
  return {
    /** One page of the directory in the chosen order, after the cursor's row. */
    page(db: Database, f: CustomerFilter, sort: CustomerSort, after: CustomerAfter, limit: number) {
      let query = filtered(db, f).select(ROW);
      if (after !== null) {
        const { value, id } = after;
        query = query.where(
          sort === '-lastSeenAt'
            ? sql<boolean>`(c.last_seen_at, c.id) < (${new Date(String(value))}, ${id})`
            : sort === '-udhaarDue'
              ? sql<boolean>`(c.udhaar_due_paise, c.id) < (${Number(value)}, ${id})`
              : sql<boolean>`(lower(c.name), c.id) > (${String(value)}, ${id})`,
        );
      }
      query =
        sort === '-lastSeenAt'
          ? query.orderBy('c.last_seen_at', 'desc').orderBy('c.id', 'desc')
          : sort === '-udhaarDue'
            ? query.orderBy('c.udhaar_due_paise', 'desc').orderBy('c.id', 'desc')
            : query.orderBy(sql`lower(c.name)`).orderBy('c.id');
      return query.limit(limit).execute();
    },

    /** The directory's counts, over every customer. */
    summary: (db: Database) =>
      db
        .selectFrom('customers.customers as c')
        .select([
          sql<number>`count(*)::int`.as('all_count'),
          sql<number>`(count(*) filter (where 'Udhaar' = any(c.tags)))::int`.as('udhaar_count'),
          sql<number>`coalesce(sum(c.udhaar_due_paise), 0)::bigint`.as('outstanding'),
        ])
        .executeTakeFirstOrThrow(),

    find: (db: Database, id: number) =>
      db
        .selectFrom('customers.customers as c')
        .select(ROW)
        .select(
          sql<boolean>`exists (select 1 from customers.udhaar_ledger l
            where l.customer_id = c.id)`.as('has_ledger'),
        )
        .where('c.id', '=', id)
        .executeTakeFirst(),

    /** The newest `limit` ledger rows, newest first, with balances over the whole history. */
    ledger: (db: Database, customerId: number, limit: number) =>
      db
        .selectFrom((qb) =>
          qb
            .selectFrom('customers.udhaar_ledger as l')
            .leftJoin('sales.bills as b', 'b.id', 'l.bill_id')
            .leftJoin('finance.udhaar_receipts as r', 'r.ledger_entry_id', 'l.id')
            .select([
              'l.id',
              'l.created_at',
              'l.business_date',
              'l.entry_type',
              'l.description',
              'l.amount_paise',
              'b.bill_no',
              'r.code as receipt_code',
              sql<number>`sum(l.amount_paise) over (order by l.created_at, l.id)::bigint`.as(
                'running_paise',
              ),
            ])
            .where('l.customer_id', '=', customerId)
            .as('x'),
        )
        .selectAll()
        .orderBy('x.created_at', 'desc')
        .orderBy('x.id', 'desc')
        .limit(limit)
        .execute(),

    /** The customer's bills, newest first, after the cursor's bill, with how each was paid. */
    bills(
      db: Database,
      customerId: number,
      after: { createdAt: Date; id: number } | null,
      limit: number,
    ) {
      let query = db
        .selectFrom('sales.bills as b')
        .select([
          'b.id',
          'b.bill_no',
          'b.created_at',
          'b.total_paise',
          'b.status',
          sql<string[]>`array(select distinct p.mode from sales.bill_payments p
            where p.bill_id = b.id and p.direction <> 'refund')`.as('modes'),
        ])
        .where('b.customer_id', '=', customerId);
      if (after !== null) {
        query = query.where(sql<boolean>`(b.created_at, b.id) < (${after.createdAt}, ${after.id})`);
      }
      return query.orderBy('b.created_at', 'desc').orderBy('b.id', 'desc').limit(limit).execute();
    },

    exists: async (db: Database, id: number): Promise<boolean> =>
      (await db
        .selectFrom('customers.customers')
        .select('id')
        .where('id', '=', id)
        .executeTakeFirst()) !== undefined,

    /** The customer's debt, locked for a change (14 §6). */
    lockById: (db: Database, customerId: number) =>
      db
        .selectFrom('customers.customers')
        .select(['id', 'udhaar_due_paise'])
        .where('id', '=', customerId)
        .forUpdate()
        .executeTakeFirst(),

    insertLedgerPayment: (
      db: Database,
      entry: {
        customerId: number;
        amountPaise: number;
        description: string;
        businessDate: string;
        actorId: number;
      },
    ) =>
      db
        .insertInto('customers.udhaar_ledger')
        .values({
          customer_id: entry.customerId,
          entry_type: 'payment',
          amount_paise: entry.amountPaise,
          description: entry.description,
          business_date: entry.businessDate,
          actor_type: 'admin_user',
          actor_id: entry.actorId,
        })
        .returning('id')
        .executeTakeFirstOrThrow(),

    async insertReceipt(
      db: Database,
      receipt: {
        code: string;
        customerId: number;
        amountPaise: number;
        businessDate: string;
        receivedByUserId: number;
        ledgerEntryId: number;
      },
    ): Promise<void> {
      await db
        .insertInto('finance.udhaar_receipts')
        .values({
          code: receipt.code,
          customer_id: receipt.customerId,
          amount_paise: receipt.amountPaise,
          mode: 'cash',
          business_date: receipt.businessDate,
          received_by_user_id: receipt.receivedByUserId,
          ledger_entry_id: receipt.ledgerEntryId,
        })
        .execute();
    },

    /** Lowers the debt and answers what is left (the CHECK keeps it at 0 or more). */
    async decrementDue(db: Database, customerId: number, amountPaise: number): Promise<number> {
      const row = await db
        .updateTable('customers.customers')
        .set({ udhaar_due_paise: sql`udhaar_due_paise - ${amountPaise}` })
        .where('id', '=', customerId)
        .returning('udhaar_due_paise')
        .executeTakeFirstOrThrow();
      return row.udhaar_due_paise;
    },
  };
}

export type CustomersRepository = ReturnType<typeof createCustomersRepository>;
