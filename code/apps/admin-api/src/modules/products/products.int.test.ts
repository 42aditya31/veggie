import { randomUUID } from 'node:crypto';

import {
  CategoriesResponse,
  ProductDto,
  ProductsResponse,
  UpdateMarginsResponse,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import { createAdminUser, createProduct, productCategories } from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

const BASE = '/api/admin/v1';

let tdb: TestDb;
let app: FastifyInstance;
let ownerCookie: string;
let cats: Awaited<ReturnType<typeof productCategories>>;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-02T06:00:00.000Z') });
  const owner = await createAdminUser(tdb.db, { role: 'owner' });
  ownerCookie = await loginCookie(app, owner.mobile);
  cats = await productCategories(tdb.db);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const send = (
  method: 'POST' | 'PATCH',
  url: string,
  payload: object,
  options: { cookie?: string; ifMatch?: number } = {},
) =>
  app.inject({
    method,
    url: `${BASE}${url}`,
    headers: {
      ...CLIENT_HEADERS,
      cookie: options.cookie ?? ownerCookie,
      ...(options.ifMatch === undefined ? {} : { 'if-match': `"${String(options.ifMatch)}"` }),
    },
    payload,
  });
const get = (url: string, cookie = ownerCookie) =>
  app.inject({ method: 'GET', url: `${BASE}${url}`, headers: { cookie } });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const managerCookie = async () => loginCookie(app, (await createAdminUser(tdb.db)).mobile);
const versionOf = (row: { updated_at: Date }) => row.updated_at.getTime();
const events = (productId: number) =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['type', 'text', 'payload'])
    .where('entity_type', '=', 'product')
    .where('entity_id', '=', String(productId))
    .orderBy('seq')
    .execute();
const stockOf = (productId: number) =>
  tdb.db
    .selectFrom('inventory.stock_levels')
    .select(['on_hand_milli', 'mismatch'])
    .where('product_id', '=', productId)
    .executeTakeFirstOrThrow();

describe('categories (04 #13)', () => {
  it('lists the seven categories in the design’s order', async () => {
    const body = CategoriesResponse.parse((await get('/categories')).json());

    expect(body.items.map((c) => c.name)).toEqual(
      expect.arrayContaining(['Vegetables', 'Leafy', 'Fruits', 'Snacks']),
    );
    const order = body.items.map((c) => c.sortOrder);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe('POST /products (04 #16)', () => {
  const tomato = () => ({
    name: `Tomato ${randomUUID().slice(0, 6)}`,
    nameHi: 'Tamatar',
    categoryId: cats.vegetables,
    unit: 'kg',
    costPaise: 2_800,
    marginPct: 40,
    trackStock: true,
    onHandMilli: 10_000,
  });

  it('prices a new product from cost and margin and records its opening stock', async () => {
    const input = tomato();
    const { icon: categoryIcon } = await tdb.db
      .selectFrom('catalog.categories')
      .select('icon')
      .where('id', '=', input.categoryId)
      .executeTakeFirstOrThrow();
    const res = await send('POST', '/products', input);

    expect(res.statusCode).toBe(201);
    const body = ProductDto.parse(res.json());
    expect(body).toMatchObject({
      name: input.name,
      nameHi: 'Tamatar',
      pricePaise: 3_900,
      costPaise: 2_800,
      marginPct: 40,
      earnPerUnitPaise: 1_100,
      onHandMilli: 10_000,
      mismatch: false,
      icon: categoryIcon,
    });
    expect(res.headers.location).toBe(`${BASE}/products/${String(body.id)}`);
    expect(res.headers.etag).toBe(`"${String(body.version)}"`);
    const movement = await tdb.db
      .selectFrom('inventory.stock_movements')
      .select(['type', 'delta_milli', 'note'])
      .where('product_id', '=', body.id)
      .executeTakeFirstOrThrow();
    expect(movement).toEqual({ type: 'receive', delta_milli: 10_000, note: 'Opening stock' });
    expect(await events(body.id)).toMatchObject([
      { type: 'product.updated', text: `${input.name} added`, payload: { fields: ['created'] } },
      { type: 'stock.changed', text: null, payload: { reason: 'opening' } },
    ]);
  });

  it('refuses a price above MRP, an unknown category, and the Manager', async () => {
    const aboveMrp = await send('POST', '/products', { ...tomato(), mrpPaise: 3_500 });
    expect(aboveMrp.statusCode).toBe(422);
    expect(errorOf(aboveMrp).message).toBe('Price goes above MRP ₹35. Lower the margin.');
    const unknown = await send('POST', '/products', { ...tomato(), categoryId: 99 });
    expect(errorOf(unknown).message).toBe('Pick a category.');
    const manager = await send('POST', '/products', tomato(), { cookie: await managerCookie() });
    expect(manager.statusCode).toBe(403);
  });
});

describe('GET /products (04 #14, #15)', () => {
  it('filters with chip counts and search; the Manager sees no cost', async () => {
    const tag = `t${randomUUID().slice(0, 6)}`;
    const counts = async () => ProductsResponse.parse((await get('/products')).json()).counts;
    const before = await counts();
    const empty = await createProduct(tdb.db, { categoryId: cats.vegetables, name: `Okra ${tag}` });
    const out = await createProduct(tdb.db, {
      categoryId: cats.leafy,
      name: `Coriander ${tag}`,
      trackStock: false,
      available: false,
    });
    await createProduct(tdb.db, { categoryId: cats.leafy, name: `Mint ${tag}`, trackStock: false });
    await createProduct(tdb.db, {
      categoryId: cats.fruits,
      name: `Apple ${tag}`,
      onHandMilli: 5_000,
    });

    const after = await counts();
    expect([after.all, after.outOfStock, after.notTracked]).toEqual([
      before.all + 4,
      before.outOfStock + 2,
      before.notTracked + 2,
    ]);
    const outOfStock = ProductsResponse.parse(
      (await get(`/products?filter=out_of_stock&q=${tag}`)).json(),
    );
    expect(outOfStock.items.map((p) => p.id)).toEqual([empty.id, out.id]);
    const asManager = ProductsResponse.parse(
      (await get(`/products?q=${tag}`, await managerCookie())).json(),
    );
    expect(asManager.items).toHaveLength(4);
    expect(asManager.items.every((p) => !('costPaise' in p) && !('marginPct' in p))).toBe(true);
    const one = await get(`/products/${String(empty.id)}`);
    expect(one.headers.etag).toBe(`"${String(versionOf(empty))}"`);
  });
});

describe('PATCH /products/{id} (04 #17)', () => {
  it('keeps the price unless cost or margin changes', async () => {
    // Stored at ₹40 although ₹28 at 40 % works out to ₹39: no re-rounding on other edits.
    const product = await createProduct(tdb.db, { categoryId: cats.vegetables, pricePaise: 4_000 });
    const patch = (body: object) =>
      send('PATCH', `/products/${String(product.id)}`, body, { ifMatch: versionOf(product) });

    const renamed = ProductDto.parse((await patch({ name: 'Tomato Desi' })).json());
    expect(renamed.pricePaise).toBe(4_000);
    const repriced = ProductDto.parse((await patch({ marginPct: 50 })).json());
    expect(repriced.pricePaise).toBe(4_200);
    expect(await events(product.id)).toMatchObject([
      { text: 'Tomato Desi updated', payload: { fields: ['details'] } },
      { text: 'Tomato Desi updated', payload: { fields: ['margin', 'price'] } },
    ]);
    const history = await tdb.db
      .selectFrom('catalog.price_history')
      .select(['price_paise', 'source'])
      .where('product_id', '=', product.id)
      .execute();
    expect(history).toEqual([{ price_paise: 4_200, source: 'product_edit' }]);
  });

  it('changes the unit only while there is no counted stock (review F-21)', async () => {
    const stocked = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      onHandMilli: 5_000,
    });
    const empty = await createProduct(tdb.db, { categoryId: cats.vegetables, onHandMilli: 0 });
    const loose = await createProduct(tdb.db, {
      categoryId: cats.leafy,
      trackStock: false,
      onHandMilli: 3_000,
    });
    const toPieces = (product: { id: number; updated_at: Date }) =>
      send(
        'PATCH',
        `/products/${String(product.id)}`,
        { unit: 'piece' },
        { ifMatch: versionOf(product) },
      );

    const refused = await toPieces(stocked);
    expect(refused.statusCode).toBe(422);
    expect(errorOf(refused)).toMatchObject({
      code: 'PRODUCT_HAS_STOCK',
      message: 'Bring the stock to 0 before changing the unit.',
    });
    expect((await toPieces(empty)).statusCode).toBe(200);
    expect((await toPieces(loose)).statusCode).toBe(200); // its stock is not counted
  });

  it('refuses a cost that lifts the price above the MRP, and changes nothing', async () => {
    const product = await createProduct(tdb.db, { categoryId: cats.vegetables, mrpPaise: 4_000 });

    const res = await send(
      'PATCH',
      `/products/${String(product.id)}`,
      { costPaise: 3_000, nameHi: 'Tamatar' }, // ₹30 + 40 % = ₹42
      { ifMatch: versionOf(product) },
    );

    expect(res.statusCode).toBe(422);
    expect(errorOf(res)).toMatchObject({
      code: 'PRICE_ABOVE_MRP',
      message: 'Price goes above MRP ₹40. Lower the margin.',
    });
    const now = ProductDto.parse((await get(`/products/${String(product.id)}`)).json());
    expect(now).toMatchObject({ costPaise: 2_800, pricePaise: 3_900, nameHi: '' });
    expect(await events(product.id)).toEqual([]);
  });

  it('lets the Manager edit details and stock but not cost, and guards the MRP', async () => {
    const product = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const cookie = await managerCookie();
    const patch = (body: object) =>
      send('PATCH', `/products/${String(product.id)}`, body, {
        cookie,
        ifMatch: versionOf(product),
      });

    expect((await patch({ costPaise: 3_000 })).statusCode).toBe(403);
    const lowMrp = await patch({ mrpPaise: 3_500 });
    expect(errorOf(lowMrp)).toMatchObject({
      code: 'MRP_BELOW_PRICE',
      message: "MRP can't be below the selling price ₹39.",
    });
    const favourite = ProductDto.parse((await patch({ favourite: true })).json());
    expect(favourite).toMatchObject({ favourite: true });
    expect(favourite).not.toHaveProperty('costPaise');
  });

  it('records a changed stock number as a correction and keeps the mismatch flag', async () => {
    const product = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      onHandMilli: 5_000,
      mismatch: true,
    });
    const res = await send(
      'PATCH',
      `/products/${String(product.id)}`,
      { onHandMilli: 8_000 },
      { ifMatch: versionOf(product) },
    );

    expect(ProductDto.parse(res.json())).toMatchObject({ onHandMilli: 8_000, mismatch: true });
    expect(await stockOf(product.id)).toEqual({ on_hand_milli: 8_000, mismatch: true });
    const movement = await tdb.db
      .selectFrom('inventory.stock_movements')
      .select(['type', 'delta_milli', 'ref_type'])
      .where('product_id', '=', product.id)
      .executeTakeFirstOrThrow();
    expect(movement).toEqual({
      type: 'count_correction',
      delta_milli: 3_000,
      ref_type: 'product_form',
    });
    expect(await events(product.id)).toMatchObject([
      { type: 'stock.changed', payload: { reason: 'product_form' } },
    ]);
    const loose = await createProduct(tdb.db, { categoryId: cats.leafy, trackStock: false });
    const untracked = await send(
      'PATCH',
      `/products/${String(loose.id)}`,
      { onHandMilli: 1_000 },
      { ifMatch: versionOf(loose) },
    );
    expect(errorOf(untracked).code).toBe('PRODUCT_NOT_TRACKED');
  });

  it('refuses an old version, and a removed product', async () => {
    const product = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const stale = await send(
      'PATCH',
      `/products/${String(product.id)}`,
      { name: 'Late' },
      { ifMatch: versionOf(product) - 1 },
    );
    expect(stale.statusCode).toBe(412);
    expect(errorOf(stale).details).toMatchObject({ current: { id: product.id } });

    await send('POST', `/products/${String(product.id)}/archive`, {});
    const archived = await send(
      'PATCH',
      `/products/${String(product.id)}`,
      { name: 'Late' },
      { ifMatch: versionOf(product) },
    );
    expect(errorOf(archived)).toMatchObject({
      code: 'PRODUCT_ARCHIVED',
      message: 'This product was removed from the list.',
    });
    expect((await get(`/products/${String(product.id)}`)).statusCode).toBe(404);
  });
});

describe('POST /products/{id}/archive (04 #18)', () => {
  it('removes a product once, for the owner only', async () => {
    const product = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: 'Bitter gourd',
    });
    const archive = (cookie?: string) =>
      send('POST', `/products/${String(product.id)}/archive`, {}, cookie ? { cookie } : {});

    expect((await archive(await managerCookie())).statusCode).toBe(403);
    const first = await archive();
    const again = await archive();

    expect(first.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    expect(await events(product.id)).toMatchObject([
      { text: 'Bitter gourd removed', payload: { fields: ['archived'] } },
    ]);
  });
});

describe('POST /products/margin-updates (04 #19)', () => {
  it('reprices the changed products; one price above MRP stops the batch', async () => {
    const a = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const b = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const capped = await createProduct(tdb.db, { categoryId: cats.vegetables, mrpPaise: 4_000 });

    const res = await send('POST', '/products/margin-updates', {
      items: [
        { productId: a.id, marginPct: 50 },
        { productId: b.id, marginPct: 40 },
      ],
    });

    expect(UpdateMarginsResponse.parse(res.json())).toEqual({
      changed: 1,
      items: [
        { productId: a.id, marginPct: 50, pricePaise: 4_200, priceChanged: true },
        { productId: b.id, marginPct: 40, pricePaise: 3_900, priceChanged: false },
      ],
    });
    expect(await events(a.id)).toMatchObject([{ text: 'Margins updated for 1 product' }]);

    const refused = await send('POST', '/products/margin-updates', {
      items: [
        { productId: a.id, marginPct: 60 },
        { productId: capped.id, marginPct: 50 },
      ],
    });
    expect(refused.statusCode).toBe(422);
    expect(errorOf(refused).details).toEqual({ productId: capped.id });
    const unchanged = ProductDto.parse((await get(`/products/${String(a.id)}`)).json());
    expect(unchanged.marginPct).toBe(50);
  });
});
