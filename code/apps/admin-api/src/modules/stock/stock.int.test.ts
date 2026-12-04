import { randomUUID } from 'node:crypto';

import {
  CountStockResponse,
  MismatchesResponse,
  ReceiveStockResponse,
  RecordWastageResponse,
  StockOverviewResponse,
  WastageResponse,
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
let owner: { id: number; mobile: string };
let ownerCookie: string;
let cats: Awaited<ReturnType<typeof productCategories>>;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-02T06:00:00.000Z') });
  owner = await createAdminUser(tdb.db, { role: 'owner' });
  ownerCookie = await loginCookie(app, owner.mobile);
  cats = await productCategories(tdb.db);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const post = (url: string, payload: object, options: { cookie?: string; key?: string } = {}) =>
  app.inject({
    method: 'POST',
    url: `${BASE}${url}`,
    headers: {
      ...CLIENT_HEADERS,
      cookie: options.cookie ?? ownerCookie,
      'idempotency-key': options.key ?? randomUUID(),
    },
    payload,
  });
const get = (url: string, cookie = ownerCookie) =>
  app.inject({ method: 'GET', url: `${BASE}${url}`, headers: { cookie } });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const managerCookie = async () => loginCookie(app, (await createAdminUser(tdb.db)).mobile);
const activityOf = (productId: number) =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['text', 'payload'])
    .where('type', '=', 'stock.changed')
    .where('entity_id', '=', String(productId))
    .orderBy('seq')
    .execute();

describe('GET /stock/overview (04 #20)', () => {
  it('adds up stock value, low stock, wastage and mismatches; no value for the Manager', async () => {
    const overview = async (cookie = ownerCookie) =>
      StockOverviewResponse.parse((await get('/stock/overview', cookie)).json());
    const before = await overview();
    const tag = `t${randomUUID().slice(0, 6)}`;
    // ₹28 cost: 10 kg → ₹280; 2 kg is low; −1 kg is low and worth nothing.
    await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: `Potato ${tag}`,
      onHandMilli: 10_000,
    });
    await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: `Ginger ${tag}`,
      onHandMilli: 2_000,
    });
    const flagged = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: `Chilli ${tag}`,
      onHandMilli: -1_000,
      mismatch: true,
    });
    await createProduct(tdb.db, { categoryId: cats.leafy, name: `Mint ${tag}`, trackStock: false });

    const after = await overview();

    const value = (body: StockOverviewResponse) => body.kpis.stockValueAtCostPaise ?? 0;
    expect(value(after) - value(before)).toBe(28_000 + 5_600);
    expect(after.kpis.trackedCount - before.kpis.trackedCount).toBe(3);
    expect(after.kpis.runningLow.count - before.kpis.runningLow.count).toBe(2);
    expect(after.kpis.runningLow.names).toEqual(
      expect.arrayContaining([`Ginger ${tag}`, `Chilli ${tag}`]),
    );
    expect(after.kpis.mismatchCount - before.kpis.mismatchCount).toBe(1);
    expect(after.items.find((i) => i.productId === flagged.id)).toMatchObject({
      onHandMilli: -1_000,
      mismatch: true,
    });
    const manager = await overview(await managerCookie());
    expect(manager.kpis).not.toHaveProperty('stockValueAtCostPaise');
  });
});

describe('POST /stock/receipts (04 #21)', () => {
  it('adds received goods once, for the Manager too', async () => {
    const tomato = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: 'Tomato',
      onHandMilli: 1_000,
    });
    const key = randomUUID();
    const cookie = await managerCookie();
    const body = { productId: tomato.id, qtyMilli: 5_000 };

    const first = await post('/stock/receipts', body, { key, cookie });
    const replay = await post('/stock/receipts', body, { key, cookie });

    expect(first.statusCode).toBe(201);
    expect(ReceiveStockResponse.parse(first.json()).product).toEqual({
      id: tomato.id,
      onHandMilli: 6_000,
      mismatch: false,
    });
    expect(replay.json()).toEqual(first.json());
    const movements = await tdb.db
      .selectFrom('inventory.stock_movements')
      .select(['type', 'delta_milli'])
      .where('product_id', '=', tomato.id)
      .execute();
    expect(movements).toEqual([{ type: 'receive', delta_milli: 5_000 }]);
    expect(await activityOf(tomato.id)).toEqual([
      { text: 'Stock added: Tomato +5', payload: { productIds: [tomato.id], reason: 'receive' } },
    ]);
  });

  it('refuses untracked and unknown products', async () => {
    const loose = await createProduct(tdb.db, { categoryId: cats.leafy, trackStock: false });
    const untracked = await post('/stock/receipts', { productId: loose.id, qtyMilli: 1_000 });
    expect(errorOf(untracked)).toMatchObject({
      code: 'PRODUCT_NOT_TRACKED',
      message: 'Turn on stock tracking for this item first.',
    });
    expect(
      (await post('/stock/receipts', { productId: 2_147_000_000, qtyMilli: 1_000 })).statusCode,
    ).toBe(404);
  });
});

describe('wastage (04 #22, #23)', () => {
  it('keeps a mismatch open when goods are received: only a count clears it', async () => {
    const product = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      onHandMilli: -2_000,
      mismatch: true,
    });

    const res = await post('/stock/receipts', { productId: product.id, qtyMilli: 5_000 });

    expect(ReceiveStockResponse.parse(res.json()).product).toEqual({
      id: product.id,
      onHandMilli: 3_000,
      mismatch: true,
    });
  });

  it('records wastage at cost, may go below zero, and lists the day', async () => {
    const tomato = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: 'Tomato',
      onHandMilli: 1_000,
    });
    const loose = await createProduct(tdb.db, { categoryId: cats.leafy, trackStock: false });

    const res = await post('/stock/wastage', {
      productId: tomato.id,
      qtyMilli: 1_500,
      reason: 'spoiled',
    });

    expect(RecordWastageResponse.parse(res.json())).toMatchObject({
      costPaise: 4_200,
      product: { id: tomato.id, onHandMilli: -500 },
    });
    expect((await activityOf(tomato.id))[0]?.text).toBe('Wastage: Tomato 1.5 · Spoiled');
    const untracked = RecordWastageResponse.parse(
      (
        await post('/stock/wastage', { productId: loose.id, qtyMilli: 1_000, reason: 'self_use' })
      ).json(),
    );
    expect(untracked.product.onHandMilli).toBeNull();

    const list = WastageResponse.parse(
      (await get('/stock/wastage?limit=1', await managerCookie())).json(),
    );
    expect(list.items).toMatchObject([
      { productId: loose.id, reason: 'self_use', createdBy: { id: owner.id } },
    ]);
    // The Manager gets no cost (review F-15); the owner's page below has it.
    expect(list.items[0]).not.toHaveProperty('costPaise');
    expect(list.summary).not.toHaveProperty('totalCostPaise');
    expect(list.summary.entries).toBeGreaterThanOrEqual(2);
    const next = WastageResponse.parse(
      (await get(`/stock/wastage?limit=1&cursor=${list.nextCursor ?? ''}`)).json(),
    );
    expect(next.items[0]).toMatchObject({
      productId: tomato.id,
      reason: 'spoiled',
      costPaise: 4_200,
    });
    const otherDay = WastageResponse.parse((await get('/stock/wastage?date=2020-01-01')).json());
    expect(otherDay).toMatchObject({ items: [], summary: { totalCostPaise: 0, entries: 0 } });
  });
});

describe('count & correct (04 #24, #25)', () => {
  it('sets the counted stock, clears the flag and keeps the count', async () => {
    const chilli = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: 'Chilli',
      onHandMilli: -2_000,
      mismatch: true,
    });
    const flaggedIds = async () =>
      MismatchesResponse.parse((await get('/stock/mismatches')).json()).items.map(
        (i) => i.productId,
      );
    expect(await flaggedIds()).toContain(chilli.id);

    const res = await post('/stock/counts', { productId: chilli.id, countedMilli: 20_000 });

    expect(res.statusCode).toBe(201);
    expect(CountStockResponse.parse(res.json())).toMatchObject({
      previousMilli: -2_000,
      countedMilli: 20_000,
      deltaMilli: 22_000,
      product: { id: chilli.id, onHandMilli: 20_000, mismatch: false },
    });
    expect(await flaggedIds()).not.toContain(chilli.id);
    const count = await tdb.db
      .selectFrom('inventory.stock_counts')
      .select(['previous_milli', 'cleared_mismatch'])
      .where('product_id', '=', chilli.id)
      .executeTakeFirstOrThrow();
    expect(count).toEqual({ previous_milli: -2_000, cleared_mismatch: true });
    expect(await activityOf(chilli.id)).toEqual([
      {
        text: 'Chilli counted & corrected',
        payload: { productIds: [chilli.id], reason: 'count_correction' },
      },
    ]);
  });

  it('keeps a count that matches, without a movement', async () => {
    const potato = await createProduct(tdb.db, { categoryId: cats.vegetables, onHandMilli: 3_000 });

    const res = await post('/stock/counts', { productId: potato.id, countedMilli: 3_000 });

    expect(CountStockResponse.parse(res.json()).deltaMilli).toBe(0);
    const movements = await tdb.db
      .selectFrom('inventory.stock_movements')
      .select('id')
      .where('product_id', '=', potato.id)
      .execute();
    expect(movements).toEqual([]);
  });
});
