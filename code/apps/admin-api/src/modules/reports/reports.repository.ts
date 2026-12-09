import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** What only the reports read (04 §C.9); sales and payments come from the shared figures. */
export function createReportsRepository() {
  return {
    /** Bills of the period first paid partly in cash and partly by UPI (rev 1). */
    async splitBills(db: Database, from: string, to: string): Promise<number> {
      const paidIn = (mode: string) => sql<boolean>`exists (select 1 from sales.bill_payments p
        where p.bill_id = b.id and p.rev = 1 and p.direction = 'sale' and p.mode = ${mode})`;
      const row = await db
        .selectFrom('sales.bills as b')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('b.business_date', '>=', from)
        .where('b.business_date', '<=', to)
        .where(paidIn('cash'))
        .where(paidIn('upi'))
        .executeTakeFirstOrThrow();
      return row.n;
    },

    wastageByDay: (db: Database, from: string, to: string) =>
      db
        .selectFrom('inventory.wastage_entries')
        .select([
          'business_date',
          sql<number>`count(*)::int`.as('entries'),
          sql<number>`coalesce(sum(cost_paise), 0)::bigint`.as('cost'),
        ])
        .where('business_date', '>=', from)
        .where('business_date', '<=', to)
        .groupBy('business_date')
        .execute(),

    /** Quantity and cost per product and reason. */
    wastageByProduct: (db: Database, from: string, to: string) =>
      db
        .selectFrom('inventory.wastage_entries as w')
        .innerJoin('catalog.products as p', 'p.id', 'w.product_id')
        .select([
          'p.id',
          'p.name',
          'p.unit',
          'w.reason',
          sql<number>`coalesce(sum(w.qty_milli), 0)::bigint`.as('qty'),
          sql<number>`coalesce(sum(w.cost_paise), 0)::bigint`.as('cost'),
        ])
        .where('w.business_date', '>=', from)
        .where('w.business_date', '<=', to)
        .groupBy(['p.id', 'p.name', 'p.unit', 'w.reason'])
        .execute(),
  };
}

export type ReportsRepository = ReturnType<typeof createReportsRepository>;
