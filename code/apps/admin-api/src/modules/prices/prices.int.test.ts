import { randomUUID } from 'node:crypto';

import {
  AvailabilityResponse,
  DailyCostsPreviewResponse,
  DailyCostsResponse,
  PricesResponse,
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
const NOW = '2026-12-02T06:00:00.000Z';

let tdb: TestDb;
let app: FastifyInstance;
let ownerCookie: string;
let cats: Awaited<ReturnType<typeof productCategories>>;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(NOW) });
  const owner = await createAdminUser(tdb.db, { role: 'owner' });
  ownerCookie = await loginCookie(app, owner.mobile);
  cats = await productCategories(tdb.db);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const send = (method: 'POST' | 'PUT', url: string, payload: object, cookie = ownerCookie) =>
  app.inject({
    method,
    url: `${BASE}${url}`,
    headers: { ...CLIENT_HEADERS, cookie },
    payload,
  });
const get = (url: string, cookie = ownerCookie) =>
  app.inject({ method: 'GET', url: `${BASE}${url}`, headers: { cookie } });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const managerCookie = async () => loginCookie(app, (await createAdminUser(tdb.db)).mobile);
const eventsOf = (productId: number) =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['type', 'text', 'payload'])
    .where('entity_type', '=', 'product')
    .where('entity_id', '=', String(productId))
    .orderBy('seq')
    .execute();

describe('GET /prices (04 #9)', () => {
  it('lists the grid, counting what was priced today, with filters', async () => {
    const tag = `t${randomUUID().slice(0, 6)}`;
    const before = PricesResponse.parse((await get('/prices')).json()).summary;
    const priced = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: `Onion ${tag}`,
    });
    await tdb.db
      .updateTable('catalog.products')
      .set({ price_changed_at: new Date(NOW) })
      .where('id', '=', priced.id)
      .execute();
    const entered = await createProduct(tdb.db, { categoryId: cats.leafy, name: `Spinach ${tag}` });
    await tdb.db
      .insertInto('catalog.price_history')
      .values({
        product_id: entered.id,
        business_date: '2026-12-02',
        cost_paise: 2_800,
        price_paise: 3_900,
        margin_pct: 40,
        source: 'daily_cost',
      })
      .execute();
    const mint = await createProduct(tdb.db, { categoryId: cats.leafy, name: `Mint ${tag}` });

    const body = PricesResponse.parse((await get('/prices')).json());
    expect([body.summary.updatedToday, body.summary.total]).toEqual([
      before.updatedToday + 2,
      before.total + 3,
    ]);
    const leafy = PricesResponse.parse(
      (await get(`/prices?categoryId=${String(cats.leafy)}&q=${tag}`)).json(),
    );
    expect(leafy.items.map((i) => [i.productId, i.updatedToday])).toEqual([
      [entered.id, true],
      [mint.id, false],
    ]);
    const asManager = PricesResponse.parse(
      (await get(`/prices?q=${tag}`, await managerCookie())).json(),
    );
    expect(asManager.items.every((i) => !('costPaise' in i) && !('marginPct' in i))).toBe(true);
  });
});

describe('POST /prices/daily-costs and its preview (04 #10, #11)', () => {
  it('previews each cost: counted, big change, MRP, and what would change', async () => {
    const tomato = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const onion = await createProduct(tdb.db, { categoryId: cats.vegetables, mrpPaise: 4_000 });
    const same = await createProduct(tdb.db, { categoryId: cats.vegetables });

    const res = await send('POST', '/prices/daily-costs/preview', {
      items: [
        { productId: tomato.id, costPaise: 4_500 },
        { productId: onion.id, costPaise: 2_900 },
        { productId: same.id, costPaise: 2_800 },
      ],
    });

    const body = DailyCostsPreviewResponse.parse(res.json());
    expect(body.items).toMatchObject([
      {
        productId: tomato.id,
        counted: true,
        newPricePaise: 6_300,
        bigChange: true,
        mrpExceeded: false,
      },
      { productId: onion.id, counted: true, newPricePaise: 4_100, mrpExceeded: true },
      { productId: same.id, counted: false, newPricePaise: 3_900, priceChanges: false },
    ]);
    expect(body.summary).toEqual({ costsEntered: 2, pricesChange: 2, bigChanges: 1 });
    const unknown = await send('POST', '/prices/daily-costs/preview', {
      items: [{ productId: 2_147_000_000, costPaise: 100 }],
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('never prices an item below ₹1', async () => {
    const product = await createProduct(tdb.db, { categoryId: cats.vegetables });

    const res = await send('POST', '/prices/daily-costs', {
      items: [{ productId: product.id, costPaise: 40 }], // ₹0.40 + 40 % = ₹0.56
    });

    expect(DailyCostsResponse.parse(res.json()).saved).toMatchObject([
      { productId: product.id, costPaise: 40, pricePaise: 100 },
    ]);
  });

  it('saves the changed costs with their new prices and history', async () => {
    const tomato = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const same = await createProduct(tdb.db, { categoryId: cats.vegetables });

    const res = await send('POST', '/prices/daily-costs', {
      items: [
        { productId: tomato.id, costPaise: 3_000 },
        { productId: same.id, costPaise: 2_800 },
      ],
    });

    expect(DailyCostsResponse.parse(res.json())).toEqual({
      saved: [{ productId: tomato.id, costPaise: 3_000, pricePaise: 4_200, priceChanged: true }],
      skipped: [same.id],
      summary: { saved: 1, pricesChanged: 1 },
    });
    const row = await tdb.db
      .selectFrom('catalog.products')
      .select(['cost_paise', 'price_paise', 'price_changed_at'])
      .where('id', '=', tomato.id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ cost_paise: 3_000, price_paise: 4_200, price_changed_at: new Date(NOW) });
    expect(await eventsOf(tomato.id)).toMatchObject([
      {
        type: 'product.updated',
        text: "Today's cost entered for 1 item · prices updated",
        payload: { productIds: [tomato.id], fields: ['cost', 'price'] },
      },
    ]);
    const history = await tdb.db
      .selectFrom('catalog.price_history')
      .select(['cost_paise', 'price_paise', 'source', 'business_date'])
      .where('product_id', '=', tomato.id)
      .executeTakeFirstOrThrow();
    expect(history).toEqual({
      cost_paise: 3_000,
      price_paise: 4_200,
      source: 'daily_cost',
      business_date: '2026-12-02',
    });
  });

  it('refuses the whole batch over one MRP or a removed product; the Manager sees no costs', async () => {
    const capped = await createProduct(tdb.db, { categoryId: cats.vegetables, mrpPaise: 4_000 });
    const tomato = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const refused = await send('POST', '/prices/daily-costs', {
      items: [
        { productId: tomato.id, costPaise: 3_000 },
        { productId: capped.id, costPaise: 3_000 },
      ],
    });
    expect(refused.statusCode).toBe(422);
    expect(errorOf(refused)).toMatchObject({
      code: 'PRICE_ABOVE_MRP',
      message: 'Price goes above MRP ₹40. Lower the margin.',
      details: { productId: capped.id },
    });

    await tdb.db
      .updateTable('catalog.products')
      .set({ archived_at: new Date(NOW) })
      .where('id', '=', capped.id)
      .execute();
    const archived = await send('POST', '/prices/daily-costs', {
      items: [{ productId: capped.id, costPaise: 2_500 }],
    });
    expect(errorOf(archived).code).toBe('PRODUCT_ARCHIVED');
    const manager = DailyCostsResponse.parse(
      (
        await send(
          'POST',
          '/prices/daily-costs',
          { items: [{ productId: tomato.id, costPaise: 3_000 }] },
          await managerCookie(),
        )
      ).json(),
    );
    expect(manager.saved).toEqual([
      { productId: tomato.id, pricePaise: 4_200, priceChanged: true },
    ]);
  });
});

describe('PUT /products/{id}/availability (04 #12)', () => {
  it('switches an untracked item on and off; counted stock is refused', async () => {
    const loose = await createProduct(tdb.db, { categoryId: cats.leafy, trackStock: false });
    const set = (id: number, available: boolean, cookie?: string) =>
      send('PUT', `/products/${String(id)}/availability`, { available }, cookie ?? ownerCookie);

    const off = await set(loose.id, false, await managerCookie());
    expect(AvailabilityResponse.parse(off.json())).toMatchObject({
      productId: loose.id,
      available: false,
    });
    await set(loose.id, false);
    expect(await eventsOf(loose.id)).toEqual([
      {
        type: 'product.updated',
        text: null,
        payload: { productIds: [loose.id], fields: ['availability'] },
      },
    ]);
    const tracked = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const refused = await set(tracked.id, false);
    expect(errorOf(refused)).toMatchObject({
      code: 'PRODUCT_TRACKED',
      message: "This item's stock is counted. Use Stock & wastage.",
    });
  });
});
