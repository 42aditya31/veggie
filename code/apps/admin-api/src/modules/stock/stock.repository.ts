import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** Stock levels, movements, wastage and counts (14 §4.3) with the product fields they need. */
export function createStockRepository() {
  return {
    /** Tracked products still listed, in catalogue order. */
    tracked: (db: Database) =>
      db
        .selectFrom('catalog.products as p')
        .innerJoin('catalog.categories as c', 'c.id', 'p.category_id')
        .innerJoin('inventory.stock_levels as s', 's.product_id', 'p.id')
        .select([
          'p.id',
          'p.name',
          'p.name_hi',
          'p.unit',
          'p.cost_paise',
          's.on_hand_milli',
          's.mismatch',
          sql<string>`coalesce(p.icon, c.icon)`.as('icon'),
        ])
        .where('p.archived_at', 'is', null)
        .where('p.track_stock', '=', true)
        .orderBy('c.sort_order')
        .orderBy('p.id')
        .execute(),

    /** Flagged products still listed, in catalogue order (#24). */
    mismatched: (db: Database) =>
      db
        .selectFrom('catalog.products as p')
        .innerJoin('catalog.categories as c', 'c.id', 'p.category_id')
        .innerJoin('inventory.stock_levels as s', 's.product_id', 'p.id')
        .select(['p.id', 'p.name', 'p.unit', 's.on_hand_milli', 's.mismatch_since'])
        .where('p.archived_at', 'is', null)
        .where('s.mismatch', '=', true)
        .orderBy('c.sort_order')
        .orderBy('p.id')
        .execute(),

    /** Total cost and number of one day's wastage entries. */
    wastageTotals: (db: Database, date: string) =>
      db
        .selectFrom('inventory.wastage_entries')
        .select([
          sql<number>`coalesce(sum(cost_paise), 0)::bigint`.as('cost_paise'),
          sql<number>`count(*)::int`.as('entries'),
        ])
        .where('business_date', '=', date)
        .executeTakeFirstOrThrow(),

    /** One day's wastage, newest first, entries before `before` when given. */
    wastagePage: (db: Database, date: string, before: number | null, limit: number) => {
      let query = db
        .selectFrom('inventory.wastage_entries as w')
        .innerJoin('catalog.products as p', 'p.id', 'w.product_id')
        .innerJoin('platform.admin_users as u', 'u.id', 'w.created_by_user_id')
        .select([
          'w.id',
          'w.product_id',
          'w.qty_milli',
          'w.reason',
          'w.cost_paise',
          'w.created_at',
          'p.name as product_name',
          'p.unit',
          'u.id as user_id',
          'u.name as user_name',
        ])
        .where('w.business_date', '=', date);
      if (before !== null) query = query.where('w.id', '<', before);
      return query.orderBy('w.id', 'desc').limit(limit).execute();
    },

    /** A product with its stock level, the level locked for a change (14 §6). */
    lockStock: (db: Database, productId: number) =>
      db
        .selectFrom('catalog.products as p')
        .innerJoin('inventory.stock_levels as s', 's.product_id', 'p.id')
        .select([
          'p.id',
          'p.name',
          'p.cost_paise',
          'p.track_stock',
          'p.archived_at',
          's.on_hand_milli',
          's.mismatch',
        ])
        .where('p.id', '=', productId)
        .forUpdate('s')
        .executeTakeFirst(),

    insertMovement: (
      db: Database,
      movement: {
        product_id: number;
        type: 'receive' | 'wastage' | 'count_correction';
        delta_milli: number;
        ref_type: string | null;
        actor_id: number;
      },
    ) =>
      db
        .insertInto('inventory.stock_movements')
        .values({ ...movement, actor_type: 'admin_user' })
        .returning('id')
        .executeTakeFirstOrThrow(),

    /** The level under the caller's lock; `clearMismatch` after a count. */
    async setOnHand(
      db: Database,
      productId: number,
      onHandMilli: number,
      clearMismatch = false,
    ): Promise<void> {
      await db
        .updateTable('inventory.stock_levels')
        .set({
          on_hand_milli: onHandMilli,
          ...(clearMismatch ? { mismatch: false, mismatch_since: null } : {}),
        })
        .where('product_id', '=', productId)
        .execute();
    },

    insertWastage: (
      db: Database,
      entry: {
        product_id: number;
        qty_milli: number;
        reason: string;
        cost_paise: number;
        movement_id: number;
        business_date: string;
        created_by_user_id: number;
      },
    ) =>
      db
        .insertInto('inventory.wastage_entries')
        .values(entry)
        .returning('id')
        .executeTakeFirstOrThrow(),

    insertCount: (
      db: Database,
      count: {
        product_id: number;
        counted_milli: number;
        previous_milli: number;
        movement_id: number | null;
        cleared_mismatch: boolean;
        created_by_user_id: number;
      },
    ) =>
      db
        .insertInto('inventory.stock_counts')
        .values(count)
        .returning('id')
        .executeTakeFirstOrThrow(),
  };
}

export type StockRepository = ReturnType<typeof createStockRepository>;
