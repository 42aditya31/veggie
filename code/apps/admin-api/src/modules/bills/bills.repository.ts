import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** The filters of #31, already checked by the contract. */
export interface BillFilter {
  /** Lower case. */
  q?: string;
  /** Digits only, 3 or more: also matched against the customer's mobile. */
  mobileDigits?: string;
  statuses?: readonly string[];
  terminalCode?: string;
  cashierCode?: string;
  from?: string;
  to?: string;
}

/** Net money of a bill in one mode: sales and collections in, refunds out, every revision. */
const netIn = (mode: 'cash' | 'upi' | 'credit') =>
  sql<number>`(select coalesce(sum(case when p.direction = 'refund' then -p.amount_paise
      else p.amount_paise end), 0)
    from sales.bill_payments p where p.bill_id = b.id and p.mode = ${mode})::bigint`;

/**
 * The POS's bills, read only (04 §C.7, 13 §8). Lists use the keyset `(created_at, id)` of
 * `bills_created_at_idx`; date filters use the `(business_date, …)` indexes (14 §4.7).
 */
export function createBillsRepository() {
  /** The bills matching the filters, as a query to build on. */
  function filtered(db: Database, f: BillFilter) {
    let query = db
      .selectFrom('sales.bills as b')
      .innerJoin('staff.terminals as t', 't.id', 'b.terminal_id')
      .innerJoin('staff.cashiers as c', 'c.id', 'b.cashier_id');
    if (f.q !== undefined) {
      const q = f.q;
      const digits = f.mobileDigits;
      query = query.where(
        sql<boolean>`(strpos(lower(b.bill_no), ${q}) > 0
          or strpos(lower(b.customer_name_snapshot), ${q}) > 0
          ${digits === undefined ? sql`` : sql`or strpos(coalesce(b.customer_mobile, ''), ${digits}) > 0`})`,
      );
    }
    if (f.statuses !== undefined) query = query.where('b.status', 'in', f.statuses);
    if (f.terminalCode !== undefined) query = query.where('t.code', '=', f.terminalCode);
    if (f.cashierCode !== undefined) query = query.where('c.code', '=', f.cashierCode);
    if (f.from !== undefined) query = query.where('b.business_date', '>=', f.from);
    if (f.to !== undefined) query = query.where('b.business_date', '<=', f.to);
    return query;
  }

  return {
    /** One page, newest first, after the cursor's bill. */
    page: (
      db: Database,
      f: BillFilter,
      page: { limit: number; after: { createdAt: Date; id: number } | null },
    ) => {
      let query = filtered(db, f);
      if (page.after !== null) {
        const { createdAt, id } = page.after;
        query = query.where(sql<boolean>`(b.created_at, b.id) < (${createdAt}, ${id})`);
      }
      return query
        .select([
          'b.id',
          'b.bill_no',
          'b.created_at',
          'b.business_date',
          'b.status',
          'b.rev',
          'b.customer_name_snapshot',
          'b.customer_mobile',
          'b.total_paise',
          't.code as terminal_code',
          't.name as terminal_name',
          'c.code as cashier_code',
          'c.short_name as cashier_short_name',
          sql<number>`(select count(*) from sales.bill_current_lines l
            where l.bill_id = b.id)::int`.as('item_count'),
          netIn('cash').as('cash_net_paise'),
          netIn('upi').as('upi_net_paise'),
          netIn('credit').as('credit_net_paise'),
        ])
        .orderBy('b.created_at', 'desc')
        .orderBy('b.id', 'desc')
        .limit(page.limit)
        .execute();
    },

    /** The strip of #31, over every bill of the filter. */
    async summary(db: Database, f: BillFilter) {
      const ids = filtered(db, f).select('b.id');
      const bills = await filtered(db, f)
        .select([
          sql<number>`count(*) filter (where b.status <> 'voided')::int`.as('bills'),
          sql<number>`coalesce(sum(b.total_paise) filter (where b.status <> 'voided'), 0)::bigint`.as(
            'sales_paise',
          ),
        ])
        .executeTakeFirstOrThrow();
      const money = await db
        .selectFrom('sales.bill_payments as p')
        .where('p.bill_id', 'in', ids)
        .select([
          sql<number>`coalesce(sum(case when p.direction = 'refund' then -p.amount_paise
            else p.amount_paise end) filter (where p.mode = 'cash'), 0)::bigint`.as('cash'),
          sql<number>`coalesce(sum(case when p.direction = 'refund' then -p.amount_paise
            else p.amount_paise end) filter (where p.mode = 'upi'), 0)::bigint`.as('upi'),
          sql<number>`coalesce(sum(case when p.direction = 'refund' then -p.amount_paise
            else p.amount_paise end) filter (where p.mode = 'credit'), 0)::bigint`.as('credit'),
          sql<number>`coalesce(sum(p.amount_paise) filter (where p.direction = 'refund'), 0)::bigint`.as(
            'refunded',
          ),
        ])
        .executeTakeFirstOrThrow();
      const edits = await db
        .selectFrom('sales.bill_edits as e')
        .where('e.bill_id', 'in', ids)
        .select(sql<number>`count(*)::int`.as('n'))
        .executeTakeFirstOrThrow();
      return { ...bills, ...money, edit_count: edits.n };
    },

    /** The edits of these bills, oldest first, with editor, counter and credit note. */
    edits: (db: Database, billIds: readonly number[]) =>
      billIds.length === 0
        ? Promise.resolve([])
        : db
            .selectFrom('sales.bill_edits as e')
            .innerJoin('staff.cashiers as c', 'c.id', 'e.edited_by_cashier_id')
            .innerJoin('staff.terminals as t', 't.id', 'e.terminal_id')
            .leftJoin('sales.credit_notes as cn', 'cn.edit_id', 'e.id')
            .select([
              'e.id',
              'e.bill_id',
              'e.to_rev',
              'e.created_at',
              'e.from_total_paise',
              'e.to_total_paise',
              'e.delta_paise',
              'e.settlement_mode',
              'e.approver_name_snapshot',
              'e.reason',
              'c.code as editor_code',
              'c.short_name as editor_short_name',
              't.code as terminal_code',
              'cn.cn_no',
            ])
            .where('e.bill_id', 'in', billIds)
            .orderBy('e.bill_id')
            .orderBy('e.to_rev')
            .execute(),

    /**
     * What each edit took off or put on, named as the bill's lines named the product (the newest
     * line of that product on the bill; the catalogue only if the bill never had it).
     */
    editLines: (db: Database, editIds: readonly number[]) =>
      editIds.length === 0
        ? Promise.resolve([])
        : db
            .selectFrom('sales.bill_edit_lines as l')
            .innerJoin('sales.bill_edits as e', 'e.id', 'l.edit_id')
            .innerJoin('catalog.products as pr', 'pr.id', 'l.product_id')
            .leftJoinLateral(
              (eb) =>
                eb
                  .selectFrom('sales.bill_lines as bl')
                  .select(['bl.product_name_snapshot', 'bl.unit_snapshot'])
                  .whereRef('bl.bill_id', '=', 'e.bill_id')
                  .whereRef('bl.product_id', '=', 'l.product_id')
                  .orderBy('bl.valid_from_rev', 'desc')
                  .limit(1)
                  .as('snap'),
              (join) => join.onTrue(),
            )
            .select([
              'l.edit_id',
              'l.change_milli',
              sql<string>`coalesce(snap.product_name_snapshot, pr.name)`.as('product_name'),
              sql<string>`coalesce(snap.unit_snapshot, pr.unit)`.as('unit'),
            ])
            .where('l.edit_id', 'in', editIds)
            .orderBy('l.edit_id')
            .orderBy('product_name')
            .execute(),

    /** One bill by number, with what #32 shows of it. */
    findBill: (db: Database, billNo: string) =>
      filtered(db, {})
        .select([
          'b.id',
          'b.bill_no',
          'b.created_at',
          'b.business_date',
          'b.status',
          'b.rev',
          'b.customer_name_snapshot',
          'b.customer_mobile',
          'b.subtotal_paise',
          'b.round_off_paise',
          'b.total_paise',
          't.code as terminal_code',
          't.name as terminal_name',
          'c.code as cashier_code',
          'c.short_name as cashier_short_name',
          'c.name as cashier_name',
          sql<number>`(select count(*) from sales.bill_current_lines l
            where l.bill_id = b.id)::int`.as('item_count'),
          netIn('cash').as('cash_net_paise'),
          netIn('upi').as('upi_net_paise'),
          netIn('credit').as('credit_net_paise'),
        ])
        .where('b.bill_no', '=', billNo)
        .executeTakeFirst(),

    currentLines: (db: Database, billId: number) =>
      db
        .selectFrom('sales.bill_current_lines')
        .selectAll()
        .where('bill_id', '=', billId)
        .orderBy('line_no')
        .execute(),

    payments: (db: Database, billId: number) =>
      db
        .selectFrom('sales.bill_payments')
        .select(['rev', 'direction', 'mode', 'amount_paise', 'business_date', 'created_at'])
        .where('bill_id', '=', billId)
        .orderBy('created_at')
        .orderBy('id')
        .execute(),

    creditNotes: (db: Database, billId: number) =>
      db
        .selectFrom('sales.credit_notes')
        .select(['cn_no', 'amount_paise', 'mode', 'created_at'])
        .where('bill_id', '=', billId)
        .orderBy('created_at')
        .orderBy('id')
        .execute(),

    /** True when the bill exists (#33). */
    async billExists(db: Database, billNo: string): Promise<boolean> {
      const row = await db
        .selectFrom('sales.bills')
        .select('id')
        .where('bill_no', '=', billNo)
        .executeTakeFirst();
      return row !== undefined;
    },

    /** Reprints recorded for a bill (`audit_log_entity_idx`). */
    async reprintCount(db: Database, billNo: string): Promise<number> {
      const row = await db
        .selectFrom('platform.audit_log')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('entity_type', '=', 'bill')
        .where('entity_id', '=', billNo)
        .where('action', '=', 'bill.reprint')
        .executeTakeFirstOrThrow();
      return row.n;
    },
  };
}

export type BillsRepository = ReturnType<typeof createBillsRepository>;
