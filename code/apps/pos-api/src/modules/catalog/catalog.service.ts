import type { Database } from '@vp/database';
import { type CatalogResponse, Unit } from '@vp/pos-contracts';
import { sql } from 'kysely';

import type { Clock } from '@/shared/clock';

/**
 * The catalogue for tiles, search and the weight modal (06 §C.5). Never reads cost, margin, MRP
 * or the mismatch flag. Archived products are left out.
 */
export function createCatalogService(d: { db: Database; clock: Clock }) {
  return {
    /**
     * `W/"<products max updated ms>-<count>-<stock max updated ms>"`: one cheap query, so an
     * unchanged catalogue answers 304 without the main query (06 §C.5, §E.8).
     */
    async etag(): Promise<string> {
      const row = await sql<{ p_max: string | null; n: string; s_max: string | null }>`
        select floor(extract(epoch from max(p.updated_at)) * 1000)::text as p_max,
               count(*)::text as n,
               floor(extract(epoch from max(s.updated_at)) * 1000)::text as s_max
          from catalog.products p
          join inventory.stock_levels s on s.product_id = p.id
         where p.archived_at is null`.execute(d.db);
      const r = row.rows[0];
      // Categories change rarely; their count and order are folded in through the products.
      return `W/"${r?.p_max ?? '0'}-${r?.n ?? '0'}-${r?.s_max ?? '0'}"`;
    },

    async catalog(): Promise<CatalogResponse> {
      const products = await d.db
        .selectFrom('catalog.products as p')
        .innerJoin('inventory.stock_levels as s', 's.product_id', 'p.id')
        .select([
          'p.id',
          'p.name',
          'p.name_hi',
          'p.name_dev',
          'p.category_id',
          'p.unit',
          'p.price_paise',
          'p.track_stock',
          'p.available',
          'p.favourite',
          'p.icon',
          'p.price_changed_at',
          's.on_hand_milli',
        ])
        .where('p.archived_at', 'is', null)
        .orderBy('p.category_id')
        .orderBy('p.name')
        .execute();
      const categories = await d.db
        .selectFrom('catalog.categories')
        .select(['id', 'name', 'icon', 'sort_order'])
        .orderBy('sort_order')
        .execute();
      return {
        serverTime: d.clock.now().toISOString(),
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          icon: c.icon,
          sortOrder: c.sort_order,
        })),
        products: products.map((p) => ({
          id: p.id,
          name: p.name,
          nameHi: p.name_hi === '' ? null : p.name_hi,
          nameDev: p.name_dev === '' ? null : p.name_dev,
          categoryId: p.category_id,
          unit: Unit.parse(p.unit),
          pricePaise: p.price_paise,
          trackStock: p.track_stock,
          available: p.available,
          favourite: p.favourite,
          icon: p.icon,
          priceChangedAt: p.price_changed_at?.toISOString() ?? null,
          onHandMilli: p.track_stock ? p.on_hand_milli : null,
          out: !p.track_stock && !p.available,
        })),
      };
    },
  };
}

export type CatalogService = ReturnType<typeof createCatalogService>;
