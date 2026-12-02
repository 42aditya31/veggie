import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** Products as the price grid and daily costs need them (04 §C.3). */
export function createPricesRepository() {
  return {
    /** Every listed product in catalogue order, with its stock and whether it was priced today. */
    listed: (db: Database, today: string) =>
      db
        .selectFrom('catalog.products as p')
        .innerJoin('catalog.categories as c', 'c.id', 'p.category_id')
        .innerJoin('inventory.stock_levels as s', 's.product_id', 'p.id')
        .select([
          'p.id',
          'p.name',
          'p.name_hi',
          'p.name_dev',
          'p.unit',
          'p.category_id',
          'p.price_paise',
          'p.cost_paise',
          'p.margin_pct',
          'p.track_stock',
          'p.available',
          'p.price_changed_at',
          'p.updated_at',
          's.on_hand_milli',
          sql<string>`coalesce(p.icon, c.icon)`.as('icon'),
          sql<boolean>`exists (
            select 1 from catalog.price_history h
            where h.product_id = p.id and h.business_date = ${today}::date
              and h.source = 'daily_cost')`.as('cost_entered_today'),
        ])
        .where('p.archived_at', 'is', null)
        .orderBy('c.sort_order')
        .orderBy('p.id')
        .execute(),

    /** Products by id, archived ones included; `lock` takes FOR UPDATE in id order (14 §6). */
    products: (db: Database, ids: readonly number[], lock: boolean) => {
      const query = db
        .selectFrom('catalog.products')
        .select([
          'id',
          'cost_paise',
          'margin_pct',
          'price_paise',
          'mrp_paise',
          'track_stock',
          'available',
          'archived_at',
          'updated_at',
        ])
        .where('id', 'in', ids)
        .orderBy('id');
      return (lock ? query.forUpdate() : query).execute();
    },

    async saveCost(
      db: Database,
      id: number,
      change: {
        cost_paise: number;
        price_paise: number;
        price_changed_at?: Date;
        updated_by_user_id: number;
      },
    ): Promise<void> {
      await db.updateTable('catalog.products').set(change).where('id', '=', id).execute();
    },

    async addPriceHistory(
      db: Database,
      rows: readonly {
        product_id: number;
        business_date: string;
        cost_paise: number;
        price_paise: number;
        margin_pct: number;
        changed_by_user_id: number;
      }[],
    ): Promise<void> {
      if (rows.length === 0) return;
      await db
        .insertInto('catalog.price_history')
        .values(rows.map((row) => ({ ...row, source: 'daily_cost' })))
        .execute();
    },

    setAvailability: (db: Database, id: number, available: boolean, userId: number) =>
      db
        .updateTable('catalog.products')
        .set({ available, updated_by_user_id: userId })
        .where('id', '=', id)
        .returning('updated_at')
        .executeTakeFirstOrThrow(),
  };
}

export type PricesRepository = ReturnType<typeof createPricesRepository>;
