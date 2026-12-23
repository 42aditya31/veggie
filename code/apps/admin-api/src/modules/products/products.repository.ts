import type { ProductPhoto } from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { sql } from 'kysely';

/** Values a product row is written with. */
export interface ProductValues {
  name: string;
  name_hi: string;
  category_id: number;
  unit: string;
  cost_paise: number;
  margin_pct: number;
  price_paise: number;
  mrp_paise: number | null;
  track_stock: boolean;
  favourite: boolean;
}

/** Categories, products with their stock level, price history and stock movements (14 §4.2–4.3). */
export function createProductsRepository() {
  /** A product with its stock level and its icon (its own, else its category's). */
  const withStock = (db: Database) =>
    db
      .selectFrom('catalog.products as p')
      .innerJoin('catalog.categories as c', 'c.id', 'p.category_id')
      .innerJoin('inventory.stock_levels as s', 's.product_id', 'p.id')
      .select([
        'p.id',
        'p.name',
        'p.name_hi',
        'p.name_dev',
        'p.category_id',
        'p.unit',
        'p.price_paise',
        'p.cost_paise',
        'p.margin_pct',
        'p.mrp_paise',
        'p.track_stock',
        'p.available',
        'p.favourite',
        'p.price_changed_at',
        'p.archived_at',
        'p.updated_at',
        's.on_hand_milli',
        's.mismatch',
        sql<string>`coalesce(p.icon, c.icon)`.as('icon'),
      ]);

  return {
    categories: (db: Database) =>
      db
        .selectFrom('catalog.categories')
        .select(['id', 'name', 'icon', 'sort_order'])
        .orderBy('sort_order')
        .orderBy('id')
        .execute(),

    category: (db: Database, id: number) =>
      db.selectFrom('catalog.categories').select('id').where('id', '=', id).executeTakeFirst(),

    /** Every product still listed, in catalogue order (category, then id). */
    listed: (db: Database) =>
      withStock(db)
        .where('p.archived_at', 'is', null)
        .orderBy('c.sort_order')
        .orderBy('p.id')
        .execute(),

    /** One product, archived ones included (the caller decides 404 or 409). */
    find: (db: Database, id: number) => withStock(db).where('p.id', '=', id).executeTakeFirst(),

    /** Products locked for a change, in id order (14 §6). */
    lock: (db: Database, ids: readonly number[]) =>
      db
        .selectFrom('catalog.products')
        .selectAll()
        .where('id', 'in', ids)
        .orderBy('id')
        .forUpdate()
        .execute(),

    insert: (
      db: Database,
      values: ProductValues & { price_changed_at: Date; created_by_user_id: number },
    ) =>
      db
        .insertInto('catalog.products')
        .values({ ...values, updated_by_user_id: values.created_by_user_id })
        .returning('id')
        .executeTakeFirstOrThrow(),

    async update(
      db: Database,
      id: number,
      values: Partial<ProductValues> & { updated_by_user_id: number; price_changed_at?: Date },
    ): Promise<void> {
      await db.updateTable('catalog.products').set(values).where('id', '=', id).execute();
    },

    /** The photos of these products, main first (spec 16 §3.1). */
    photos: (db: Database, productIds: readonly number[]) =>
      productIds.length === 0
        ? Promise.resolve([])
        : db
            .selectFrom('catalog.product_photos')
            .select(['product_id', 'position', 'file_id', 'thumb_file_id'])
            .where('product_id', 'in', productIds)
            .orderBy('product_id')
            .orderBy('position')
            .execute(),

    /** The product a stored file is a photo or thumbnail of, if any (archived ones included). */
    productWithPhotoFile: (db: Database, fileId: string) =>
      db
        .selectFrom('catalog.product_photos')
        .select('product_id')
        .where((eb) => eb.or([eb('file_id', '=', fileId), eb('thumb_file_id', '=', fileId)]))
        .executeTakeFirst(),

    /** Replaces a product's photos with this list; its order is the photo order. */
    async replacePhotos(
      db: Database,
      productId: number,
      photos: readonly ProductPhoto[],
      userId: number,
    ): Promise<void> {
      await db.deleteFrom('catalog.product_photos').where('product_id', '=', productId).execute();
      if (photos.length === 0) return;
      await db
        .insertInto('catalog.product_photos')
        .values(
          photos.map((photo, position) => ({
            product_id: productId,
            position,
            file_id: photo.fileId,
            thumb_file_id: photo.thumbFileId,
            created_by_user_id: userId,
          })),
        )
        .execute();
    },

    async archive(db: Database, id: number, userId: number, at: Date): Promise<void> {
      await db
        .updateTable('catalog.products')
        .set({ archived_at: at, updated_by_user_id: userId })
        .where('id', '=', id)
        .execute();
    },

    async addPriceHistory(
      db: Database,
      rows: readonly {
        product_id: number;
        business_date: string;
        cost_paise: number;
        price_paise: number;
        margin_pct: number;
        source: 'daily_cost' | 'margin_update' | 'product_edit';
        changed_by_user_id: number;
      }[],
    ): Promise<void> {
      if (rows.length === 0) return;
      await db
        .insertInto('catalog.price_history')
        .values([...rows])
        .execute();
    },

    lockStock: (db: Database, productId: number) =>
      db
        .selectFrom('inventory.stock_levels')
        .select(['on_hand_milli', 'mismatch'])
        .where('product_id', '=', productId)
        .forUpdate()
        .executeTakeFirstOrThrow(),

    /** A movement and the matching change to the level, under the caller's lock. */
    async moveStock(
      db: Database,
      movement: {
        productId: number;
        type: 'receive' | 'count_correction';
        deltaMilli: number;
        refType: string | null;
        note: string | null;
        actorId: number;
      },
    ): Promise<void> {
      await db
        .insertInto('inventory.stock_movements')
        .values({
          product_id: movement.productId,
          type: movement.type,
          delta_milli: movement.deltaMilli,
          ref_type: movement.refType,
          note: movement.note,
          actor_type: 'admin_user',
          actor_id: movement.actorId,
        })
        .execute();
      await db
        .updateTable('inventory.stock_levels')
        .set({ on_hand_milli: sql`on_hand_milli + ${movement.deltaMilli}` })
        .where('product_id', '=', movement.productId)
        .execute();
    },
  };
}

export type ProductsRepository = ReturnType<typeof createProductsRepository>;
export type ProductRow = NonNullable<Awaited<ReturnType<ProductsRepository['find']>>>;
