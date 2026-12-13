import { randomUUID } from 'node:crypto';
import type { ReadStream } from 'node:fs';
import type { Readable } from 'node:stream';

import type {
  CategoriesResponse,
  CreateProductRequest,
  ProductDto,
  ProductPhoto,
  ProductPhotoUploadResponse,
  ProductsQuery,
  ProductsResponse,
  UpdateMarginsRequest,
  UpdateMarginsResponse,
  UpdateProductRequest,
} from '@vp/admin-contracts';
import type { PRODUCT_FIELDS } from '@vp/api-core';
import type { Database } from '@vp/database';
import { businessDate, priceFromCost } from '@vp/domain';

import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import {
  fieldInvalid,
  fileTooLarge,
  fileTypeNotAllowed,
  forbidden,
  mrpBelowPrice,
  notFound,
  preconditionFailed,
  priceAboveMrp,
  productArchived,
  productHasStock,
  productNotTracked,
  photoMissing,
} from '@/shared/errors';
import { type FileStore, NotAnImageError, type ReceivedImage } from '@/shared/file-store';
import { can } from '@/shared/permissions';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { FilesRepository } from '@/shared/repositories/files.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';
import { versionOf } from '@/shared/version';

import { isOutOfStock, toProductDto } from './products.mapper';
import type { ProductsRepository, ProductValues } from './products.repository';

type ProductField = (typeof PRODUCT_FIELDS)[number];
type LockedProduct = Awaited<ReturnType<ProductsRepository['lock']>>[number];

const valuesOf = (row: LockedProduct): ProductValues => ({
  name: row.name,
  name_hi: row.name_hi,
  category_id: row.category_id,
  unit: row.unit,
  cost_paise: row.cost_paise,
  margin_pct: row.margin_pct,
  price_paise: row.price_paise,
  mrp_paise: row.mrp_paise,
  track_stock: row.track_stock,
  favourite: row.favourite,
});

const PRODUCT_KEYS = [
  'name',
  'name_hi',
  'category_id',
  'unit',
  'cost_paise',
  'margin_pct',
  'price_paise',
  'mrp_paise',
  'track_stock',
  'favourite',
] as const satisfies readonly (keyof ProductValues)[];
const DETAIL_KEYS = ['name', 'name_hi', 'category_id', 'unit', 'mrp_paise'] as const;

/** The event's change kinds (04 §C.16.3) between two versions of a product. */
function changedFields(before: ProductValues, after: ProductValues): ProductField[] {
  const fields: ProductField[] = [];
  if (DETAIL_KEYS.some((key) => before[key] !== after[key])) fields.push('details');
  if (before.track_stock !== after.track_stock) fields.push('stock_tracking');
  if (before.favourite !== after.favourite) fields.push('favourite');
  if (before.cost_paise !== after.cost_paise) fields.push('cost');
  if (before.margin_pct !== after.margin_pct) fields.push('margin');
  if (before.price_paise !== after.price_paise) fields.push('price');
  return fields;
}

/** Only the columns that differ, for the audit row. */
function diff(before: ProductValues, after: ProductValues) {
  const keys = PRODUCT_KEYS.filter((key) => before[key] !== after[key]);
  return {
    before: Object.fromEntries(keys.map((key) => [key, before[key]])),
    after: Object.fromEntries(keys.map((key) => [key, after[key]])),
  };
}

/** Product photo files live under this folder of `FILES_DIR` (spec 16 §3.2). */
const PHOTO_FOLDER = 'product-photos/';
const PHOTOS_MESSAGE = 'Add the photos again.';

const sameList = (a: readonly ProductPhoto[], b: readonly ProductPhoto[]): boolean =>
  a.length === b.length &&
  a.every((p, i) => p.fileId === b[i]?.fileId && p.thumbFileId === b[i].thumbFileId);

/** An upload part: a file field of the multipart form. */
export interface PhotoPart {
  fieldname: string;
  file: Readable & { truncated: boolean };
}

/** Categories and the product catalogue (04 §C.4), with product photos (spec 16). */
export function createProductsService(d: {
  db: Database;
  repo: ProductsRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
  files: FileStore;
  fileRecords: FilesRepository;
}) {
  const today = (): string => businessDate(d.clock.now());

  /** Each product's photos, main first. */
  async function photosByProduct(
    db: Database,
    ids: readonly number[],
  ): Promise<Map<number, ProductPhoto[]>> {
    const byProduct = new Map<number, ProductPhoto[]>();
    for (const row of await d.repo.photos(db, ids)) {
      const list = byProduct.get(row.product_id) ?? [];
      list.push({ fileId: row.file_id, thumbFileId: row.thumb_file_id });
      byProduct.set(row.product_id, list);
    }
    return byProduct;
  }

  async function photosOf(db: Database, id: number): Promise<ProductPhoto[]> {
    return (await photosByProduct(db, [id])).get(id) ?? [];
  }

  async function dtoOf(db: Database, actor: AdminActor, id: number): Promise<ProductDto> {
    const row = await d.repo.find(db, id);
    // Unknown or archived: both are gone for the caller.
    if (row?.archived_at !== null) throw notFound();
    return toProductDto(row, can(actor, 'finance:view_cost_profit'), await photosOf(db, id));
  }

  /**
   * Every file of the list is a stored product photo that the actor uploaded and no other
   * product uses, or one this product already has (spec 16 §3.3).
   */
  async function checkPhotos(
    db: Database,
    actor: AdminActor,
    productId: number | null,
    photos: readonly ProductPhoto[],
  ): Promise<void> {
    for (const fileId of photos.flatMap((p) => [p.fileId, p.thumbFileId])) {
      const file = await d.fileRecords.find(db, fileId);
      const usedBy = file ? await d.repo.productWithPhotoFile(db, fileId) : undefined;
      const ok =
        file?.storage_key.startsWith(PHOTO_FOLDER) === true &&
        (usedBy === undefined
          ? file.created_by_user_id === actor.userId
          : usedBy.product_id === productId);
      if (!ok) throw fieldInvalid('photos', PHOTOS_MESSAGE);
    }
  }

  /** Moves a received upload into place and records it; the file goes again if that fails. */
  async function keepPhotoFile(
    db: Database,
    actor: AdminActor,
    image: ReceivedImage,
  ): Promise<string> {
    const fileId = randomUUID();
    const month = today().slice(0, 7).replace('-', '/');
    const storageKey = `${PHOTO_FOLDER}${month}/${fileId}.${image.extension}`;
    await d.files.keep(image, storageKey);
    try {
      await d.fileRecords.insert(db, {
        id: fileId,
        storageKey,
        mimeType: image.mimeType,
        sizeBytes: image.sizeBytes,
        sha256: image.sha256,
        createdByUserId: actor.userId,
      });
    } catch (error) {
      await d.files.remove(storageKey);
      throw error;
    }
    return fileId;
  }

  async function checkCategory(db: Database, categoryId: number): Promise<void> {
    if (!(await d.repo.category(db, categoryId))) {
      throw fieldInvalid('categoryId', 'Pick a category.');
    }
  }

  return {
    /** #13: the seven categories, in the design's order. */
    async categories(): Promise<CategoriesResponse> {
      const rows = await d.repo.categories(d.db);
      return {
        items: rows.map((c) => ({ id: c.id, name: c.name, icon: c.icon, sortOrder: c.sort_order })),
      };
    },

    /** #14: the catalogue with chip counts; the counts ignore the search. */
    async list(actor: AdminActor, query: ProductsQuery): Promise<ProductsResponse> {
      const rows = await d.repo.listed(d.db);
      const q = query.q?.toLowerCase();
      const showCost = can(actor, 'finance:view_cost_profit');
      const photos = await photosByProduct(
        d.db,
        rows.map((row) => row.id),
      );
      const items = rows
        .filter((row) =>
          query.filter === 'out_of_stock'
            ? isOutOfStock(row)
            : query.filter === 'not_tracked'
              ? !row.track_stock
              : true,
        )
        .filter((row) => !q || `${row.name} ${row.name_hi}`.toLowerCase().includes(q));
      return {
        items: items.map((row) => toProductDto(row, showCost, photos.get(row.id) ?? [])),
        counts: {
          all: rows.length,
          outOfStock: rows.filter(isOutOfStock).length,
          notTracked: rows.filter((row) => !row.track_stock).length,
        },
      };
    },

    /** #15: the product form's data; archived products are gone. */
    get: (actor: AdminActor, id: number): Promise<ProductDto> => dtoOf(d.db, actor, id),

    /** #16: a new product priced from its cost and margin, with any opening stock. */
    create(actor: AdminActor, input: CreateProductRequest): Promise<ProductDto> {
      const values: ProductValues = {
        name: input.name,
        name_hi: input.nameHi ?? '',
        category_id: input.categoryId,
        unit: input.unit,
        cost_paise: input.costPaise,
        margin_pct: input.marginPct,
        price_paise: priceFromCost(input.costPaise, input.marginPct),
        mrp_paise: input.mrpPaise ?? null,
        track_stock: input.trackStock,
        favourite: input.favourite ?? false,
      };
      if (values.mrp_paise !== null && values.price_paise > values.mrp_paise) {
        throw priceAboveMrp(values.mrp_paise);
      }
      const opening = values.track_stock ? (input.onHandMilli ?? 0) : 0;
      const photos = input.photos ?? [];
      return inTransaction(d.db, async (trx): Promise<ProductDto> => {
        await checkCategory(trx, values.category_id);
        await checkPhotos(trx, actor, null, photos);
        const { id } = await d.repo.insert(trx, {
          ...values,
          price_changed_at: d.clock.now(),
          created_by_user_id: actor.userId,
        });
        const entity = { entityType: 'product', entityId: String(id), actorId: actor.userId };
        if (photos.length > 0) await d.repo.replacePhotos(trx, id, photos, actor.userId);
        if (opening > 0) {
          await d.repo.moveStock(trx, {
            productId: id,
            type: 'receive',
            deltaMilli: opening,
            refType: 'product_form',
            note: 'Opening stock',
            actorId: actor.userId,
          });
        }
        await d.repo.addPriceHistory(trx, [
          {
            product_id: id,
            business_date: today(),
            cost_paise: values.cost_paise,
            price_paise: values.price_paise,
            margin_pct: values.margin_pct,
            source: 'product_edit',
            changed_by_user_id: actor.userId,
          },
        ]);
        await d.outbox.insert(trx, {
          type: 'product.updated',
          ...entity,
          payload: { productIds: [id], fields: ['created'] },
          activity: { type: 'price', text: activityText.productAdded(values.name) },
        });
        if (opening > 0) {
          await d.outbox.insert(trx, {
            type: 'stock.changed',
            ...entity,
            payload: { productIds: [id], reason: 'opening' },
          });
        }
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'product.create',
          entityType: 'product',
          entityId: String(id),
          after: {
            ...values,
            opening_stock_milli: opening,
            ...(photos.length > 0 ? { photos } : {}),
          },
          requestId: actor.requestId,
        });
        return dtoOf(trx, actor, id);
      });
    },

    /**
     * #17: "Save product". The price is recomputed only when cost or margin changes; a changed
     * on-hand number is recorded as a correction (the mismatch flag stays). Nothing changed →
     * nothing written.
     */
    update(
      actor: AdminActor,
      id: number,
      ifMatch: number,
      input: UpdateProductRequest,
    ): Promise<ProductDto> {
      const pricing = input.costPaise !== undefined || input.marginPct !== undefined;
      if (pricing && !can(actor, 'products:edit_pricing')) throw forbidden();
      if (input.onHandMilli !== undefined && !can(actor, 'stock:adjust')) throw forbidden();
      return inTransaction(d.db, async (trx): Promise<ProductDto> => {
        const [locked] = await d.repo.lock(trx, [id]);
        if (!locked) throw notFound();
        if (locked.archived_at !== null) throw productArchived();
        if (versionOf(locked.updated_at) !== ifMatch) {
          throw preconditionFailed(await dtoOf(trx, actor, id));
        }
        const current = valuesOf(locked);
        const next: ProductValues = {
          name: input.name ?? current.name,
          name_hi: input.nameHi ?? current.name_hi,
          category_id: input.categoryId ?? current.category_id,
          unit: input.unit ?? current.unit,
          cost_paise: input.costPaise ?? current.cost_paise,
          margin_pct: input.marginPct ?? current.margin_pct,
          price_paise: current.price_paise,
          mrp_paise: input.mrpPaise === undefined ? current.mrp_paise : input.mrpPaise,
          track_stock: input.trackStock ?? current.track_stock,
          favourite: input.favourite ?? current.favourite,
        };
        const repriced =
          next.cost_paise !== current.cost_paise || next.margin_pct !== current.margin_pct;
        if (repriced) next.price_paise = priceFromCost(next.cost_paise, next.margin_pct);
        if (next.mrp_paise !== null && next.price_paise > next.mrp_paise) {
          throw repriced ? priceAboveMrp(next.mrp_paise) : mrpBelowPrice(next.price_paise);
        }
        if (next.category_id !== current.category_id) await checkCategory(trx, next.category_id);
        // The stock is kept in the old unit: count it down to 0 first (review F-21).
        if (next.unit !== current.unit && current.track_stock) {
          const level = await d.repo.lockStock(trx, id);
          if (level.on_hand_milli !== 0) throw productHasStock();
        }
        let stockDelta = 0;
        if (input.onHandMilli !== undefined) {
          if (!next.track_stock) throw productNotTracked();
          const level = await d.repo.lockStock(trx, id);
          stockDelta = input.onHandMilli - level.on_hand_milli;
        }

        const currentPhotos = await photosOf(trx, id);
        const photosChanged = input.photos !== undefined && !sameList(currentPhotos, input.photos);
        if (input.photos !== undefined && photosChanged) {
          await checkPhotos(trx, actor, id, input.photos);
        }

        const fields = changedFields(current, next);
        // Photos are part of the product's details for the counter's event (04 §C.16.3).
        if (photosChanged && !fields.includes('details')) fields.push('details');
        if (fields.length === 0 && stockDelta === 0) return dtoOf(trx, actor, id);
        const entity = { entityType: 'product', entityId: String(id), actorId: actor.userId };
        if (fields.length > 0) {
          await d.repo.update(trx, id, {
            ...next,
            updated_by_user_id: actor.userId,
            ...(next.price_paise === current.price_paise
              ? {}
              : { price_changed_at: d.clock.now() }),
          });
          if (input.photos !== undefined && photosChanged) {
            await d.repo.replacePhotos(trx, id, input.photos, actor.userId);
          }
          if (fields.some((f) => f === 'cost' || f === 'margin' || f === 'price')) {
            await d.repo.addPriceHistory(trx, [
              {
                product_id: id,
                business_date: today(),
                cost_paise: next.cost_paise,
                price_paise: next.price_paise,
                margin_pct: next.margin_pct,
                source: 'product_edit',
                changed_by_user_id: actor.userId,
              },
            ]);
          }
          await d.outbox.insert(trx, {
            type: 'product.updated',
            ...entity,
            payload: { productIds: [id], fields },
            activity: { type: 'price', text: activityText.productUpdated(next.name) },
          });
        }
        if (stockDelta !== 0) {
          await d.repo.moveStock(trx, {
            productId: id,
            type: 'count_correction',
            deltaMilli: stockDelta,
            refType: 'product_form',
            note: null,
            actorId: actor.userId,
          });
          await d.outbox.insert(trx, {
            type: 'stock.changed',
            ...entity,
            payload: { productIds: [id], reason: 'product_form' },
          });
        }
        const changes = diff(current, next);
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'product.update',
          entityType: 'product',
          entityId: String(id),
          before: photosChanged ? { ...changes.before, photos: currentPhotos } : changes.before,
          after: {
            ...changes.after,
            ...(stockDelta === 0 ? {} : { stock_delta_milli: stockDelta }),
            ...(photosChanged ? { photos: input.photos } : {}),
          },
          requestId: actor.requestId,
        });
        return dtoOf(trx, actor, id);
      });
    },

    /**
     * #98: stores a product photo's two files (spec 16 §3.2): each streamed to `tmp/`, checked
     * by its first bytes, moved to `product-photos/YYYY/MM/<id>.<ext>` and recorded. They join
     * a product when it is saved with them; unused ones go after 24 h (orphan-files job).
     */
    async uploadPhoto(
      actor: AdminActor,
      parts: AsyncIterable<PhotoPart>,
    ): Promise<ProductPhotoUploadResponse> {
      const received = new Map<'photo' | 'thumb', ReceivedImage>();
      try {
        for await (const part of parts) {
          const field = part.fieldname;
          if ((field !== 'photo' && field !== 'thumb') || received.has(field)) {
            part.file.resume();
            throw photoMissing();
          }
          const image = await d.files.receiveImage(part.file).catch((error: unknown) => {
            throw error instanceof NotAnImageError ? fileTypeNotAllowed() : error;
          });
          received.set(field, image);
          if (part.file.truncated) throw fileTooLarge();
        }
        const photo = received.get('photo');
        const thumb = received.get('thumb');
        if (!photo || !thumb) throw photoMissing();
        const fileId = await keepPhotoFile(d.db, actor, photo);
        received.delete('photo');
        const thumbFileId = await keepPhotoFile(d.db, actor, thumb);
        received.delete('thumb');
        return { fileId, thumbFileId };
      } finally {
        for (const image of received.values()) await d.files.discard(image);
      }
    },

    /**
     * #99: a product photo or thumbnail, for any signed-in user when a product (even an archived
     * one) uses it, else only for the user who uploaded it; bill photos are never served here.
     */
    async photo(
      actor: AdminActor,
      fileId: string,
    ): Promise<{ stream: ReadStream; mimeType: string; etag: string }> {
      const file = await d.fileRecords.find(d.db, fileId);
      if (!file?.storage_key.startsWith(PHOTO_FOLDER)) throw notFound();
      if (file.created_by_user_id !== actor.userId) {
        if (!(await d.repo.productWithPhotoFile(d.db, fileId))) throw notFound();
      }
      const stream = await d.files.read(file.storage_key);
      if (!stream) throw notFound();
      return { stream, mimeType: file.mime_type, etag: file.sha256.toString('hex') };
    },

    /** #18: the owner removes a product from every list; bills keep their copies (02 F5). */
    archive(actor: AdminActor, id: number): Promise<{ id: number; archivedAt: string }> {
      return inTransaction(d.db, async (trx) => {
        const [locked] = await d.repo.lock(trx, [id]);
        if (!locked) throw notFound();
        if (locked.archived_at !== null) {
          return { id, archivedAt: locked.archived_at.toISOString() };
        }
        const at = d.clock.now();
        await d.repo.archive(trx, id, actor.userId, at);
        await d.outbox.insert(trx, {
          type: 'product.updated',
          entityType: 'product',
          entityId: String(id),
          actorId: actor.userId,
          payload: { productIds: [id], fields: ['archived'] },
          activity: { type: 'price', text: activityText.productRemoved(locked.name) },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'product.archive',
          entityType: 'product',
          entityId: String(id),
          before: valuesOf(locked),
          requestId: actor.requestId,
        });
        return { id, archivedAt: at.toISOString() };
      });
    },

    /** #19: "Save margins": new prices for the changed products; one price above MRP stops all. */
    updateMargins(actor: AdminActor, input: UpdateMarginsRequest): Promise<UpdateMarginsResponse> {
      return inTransaction(d.db, async (trx): Promise<UpdateMarginsResponse> => {
        const locked = new Map(
          (
            await d.repo.lock(
              trx,
              input.items.map((i) => i.productId),
            )
          ).map((row) => [row.id, row]),
        );
        const results = input.items.map((item) => {
          const row = locked.get(item.productId);
          if (!row) throw notFound();
          if (row.archived_at !== null) throw productArchived();
          const changed = row.margin_pct !== item.marginPct;
          const pricePaise = changed
            ? priceFromCost(row.cost_paise, item.marginPct)
            : row.price_paise;
          if (changed && row.mrp_paise !== null && pricePaise > row.mrp_paise) {
            throw priceAboveMrp(row.mrp_paise, row.id);
          }
          return { row, item, changed, pricePaise, priceChanged: pricePaise !== row.price_paise };
        });
        const changed = results.filter((r) => r.changed);
        for (const { row, item, pricePaise, priceChanged } of changed) {
          await d.repo.update(trx, row.id, {
            margin_pct: item.marginPct,
            price_paise: pricePaise,
            updated_by_user_id: actor.userId,
            ...(priceChanged ? { price_changed_at: d.clock.now() } : {}),
          });
        }
        await d.repo.addPriceHistory(
          trx,
          changed.map(({ row, item, pricePaise }) => ({
            product_id: row.id,
            business_date: today(),
            cost_paise: row.cost_paise,
            price_paise: pricePaise,
            margin_pct: item.marginPct,
            source: 'margin_update' as const,
            changed_by_user_id: actor.userId,
          })),
        );
        const [first] = changed;
        if (first) {
          await d.outbox.insert(trx, {
            type: 'product.updated',
            entityType: 'product',
            entityId: String(first.row.id),
            actorId: actor.userId,
            payload: { productIds: changed.map((r) => r.row.id), fields: ['margin', 'price'] },
            activity: { type: 'price', text: activityText.marginsUpdated(changed.length) },
          });
          await d.audit.insert(trx, {
            actorType: 'admin_user',
            actorId: actor.userId,
            action: 'prices.margin_update',
            entityType: 'product',
            entityId: String(first.row.id),
            after: changed.map((r) => ({
              productId: r.row.id,
              marginPct: r.item.marginPct,
              pricePaise: r.pricePaise,
            })),
            requestId: actor.requestId,
          });
        }
        return {
          changed: changed.length,
          items: results.map((r) => ({
            productId: r.row.id,
            marginPct: r.item.marginPct,
            pricePaise: r.pricePaise,
            priceChanged: r.priceChanged,
          })),
        };
      });
    },
  };
}

export type ProductsService = ReturnType<typeof createProductsService>;
