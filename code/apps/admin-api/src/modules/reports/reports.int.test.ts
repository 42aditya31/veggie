import { DailySalesReport, PaymentModesReport, WastageReport } from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  createProduct,
  createTerminal,
  productCategories,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { createBill, signIn } from '../../../test/helpers/pos-factories';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

// Reports (04 §C.9 #39–#41) over real POS bills and wastage, for 30 Nov … 2 Dec.

const TODAY = '2026-12-02';
const PERIOD = 'from=2026-11-30&to=2026-12-02';
let tdb: TestDb;
let app: FastifyInstance;
let ownerCookie: string;
let managerCookie: string;
let shop: Awaited<ReturnType<typeof seed>>;

/**
 * Sales: 28 Nov ₹50 (the period before); 1 Dec ₹100 cash; 2 Dec ₹80 (₹30 UPI + ₹50 cash), ₹60 UPI
 * and a voided bill. Wastage: 1 Dec Tomato 1 kg spoiled ₹30, Onion 0.5 kg damaged ₹10; 2 Dec
 * Tomato 0.5 kg damaged ₹15 and 1 kg spoiled ₹30.
 */
async function seed() {
  const db = tdb.db;
  const owner = await createAdminUser(db, { role: 'owner' });
  const manager = await createAdminUser(db, { role: 'manager' });
  ownerCookie = await loginCookie(app, owner.mobile);
  managerCookie = await loginCookie(app, manager.mobile);
  const categories = await productCategories(db);
  const tomato = await createProduct(db, { categoryId: categories.vegetables, name: 'Tomato' });
  const onion = await createProduct(db, { categoryId: categories.vegetables, name: 'Onion' });
  const cashier = await createCashier(db, { pin: '1111' });
  const counter = await createTerminal(db);
  const session = await signIn(tdb, counter.id, cashier.id, new Date('2026-11-28T03:00:00Z'));
  const bill = (date: string, amountPaise: number, extra: object = {}) =>
    createBill(tdb, {
      terminalId: counter.id,
      cashierId: cashier.id,
      sessionId: session.id,
      businessDate: date,
      createdAt: new Date(`${date}T06:00:00Z`),
      lines: [
        {
          productId: tomato.id,
          name: 'Tomato',
          unit: 'kg',
          pricePaise: amountPaise,
          qtyMilli: 1_000,
        },
      ],
      ...extra,
    });
  await bill('2026-11-28', 5_000);
  await bill('2026-12-01', 10_000);
  await bill(TODAY, 8_000, { upiPartPaise: 3_000 });
  await bill(TODAY, 6_000, { mode: 'upi' });
  await bill(TODAY, 4_000, { status: 'voided', unpaid: true });

  const waste = (date: string, p: { id: number }, qtyMilli: number, reason: string, cost: number) =>
    db
      .insertInto('inventory.wastage_entries')
      .values({
        business_date: date,
        product_id: p.id,
        qty_milli: qtyMilli,
        reason,
        cost_paise: cost,
        created_by_user_id: owner.id,
      })
      .execute();
  await waste('2026-12-01', tomato, 1_000, 'Spoiled', 3_000);
  await waste('2026-12-01', onion, 500, 'Damaged', 1_000);
  await waste(TODAY, tomato, 500, 'Damaged', 1_500);
  await waste(TODAY, tomato, 1_000, 'Spoiled', 3_000);
  return { tomato, onion };
}

beforeEach(async () => {
  tdb = await openTestDb({ withPos: true });
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(`${TODAY}T06:00:00.000Z`) });
  shop = await seed();
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const get = (url: string, cookie = ownerCookie) =>
  app.inject({ method: 'GET', url: `/api/admin/v1${url}`, headers: { ...CLIENT_HEADERS, cookie } });

describe('GET /reports/daily-sales (04 #39)', () => {
  it('gives every day, the best one and the period before', async () => {
    const res = await get(`/reports/daily-sales?${PERIOD}`);

    expect(res.statusCode).toBe(200);
    expect(DailySalesReport.parse(res.json())).toEqual({
      days: [
        { date: '2026-11-30', bills: 0, salesPaise: 0, averageBillPaise: null },
        { date: '2026-12-01', bills: 1, salesPaise: 10_000, averageBillPaise: 10_000 },
        { date: TODAY, bills: 2, salesPaise: 14_000, averageBillPaise: 7_000 },
      ],
      totals: { bills: 3, salesPaise: 24_000, averageBillPaise: 8_000 },
      bestDay: { date: TODAY, salesPaise: 14_000 },
      previousPeriod: { salesPaise: 5_000, deltaPct: 380 },
    });
  });

  it('has no best day and no change when nothing was sold', async () => {
    const report = DailySalesReport.parse(
      (await get('/reports/daily-sales?from=2026-11-01&to=2026-11-02')).json(),
    );

    expect(report.bestDay).toBeNull();
    expect(report.previousPeriod).toEqual({ salesPaise: 0, deltaPct: null });
  });
});

describe('GET /reports/payment-modes (04 #40)', () => {
  it('splits cash and UPI per day and counts the split bills', async () => {
    const report = PaymentModesReport.parse((await get(`/reports/payment-modes?${PERIOD}`)).json());

    expect(report).toEqual({
      days: [
        { date: '2026-11-30', cashPaise: 0, upiPaise: 0, upiSharePct: null },
        { date: '2026-12-01', cashPaise: 10_000, upiPaise: 0, upiSharePct: 0 },
        { date: TODAY, cashPaise: 5_000, upiPaise: 9_000, upiSharePct: 64 },
      ],
      totals: {
        cashPaise: 15_000,
        upiPaise: 9_000,
        cashSharePct: 63,
        upiSharePct: 38,
        udhaarGivenPaise: 0,
        splitBills: 1,
      },
    });
  });
});

describe('GET /reports/wastage (04 #41)', () => {
  it('gives the owner the costs, the costliest product and reason', async () => {
    const report = WastageReport.parse((await get(`/reports/wastage?${PERIOD}`)).json());

    expect(report).toEqual({
      days: [
        { date: '2026-11-30', costPaise: 0 },
        { date: '2026-12-01', costPaise: 4_000 },
        { date: TODAY, costPaise: 4_500 },
      ],
      totals: { costPaise: 8_500, entries: 4, pctOfSales: 35.4 },
      topItem: {
        productId: shop.tomato.id,
        name: 'Tomato',
        unit: 'kg',
        qtyMilli: 2_500,
        mainReason: 'spoiled',
      },
      topReason: { reason: 'spoiled', sharePct: 71 },
      products: [
        {
          productId: shop.tomato.id,
          name: 'Tomato',
          unit: 'kg',
          qtyMilli: 2_500,
          mainReason: 'spoiled',
          costPaise: 7_500,
        },
        {
          productId: shop.onion.id,
          name: 'Onion',
          unit: 'kg',
          qtyMilli: 500,
          mainReason: 'damaged',
          costPaise: 1_000,
        },
      ],
    });
  });

  it('gives the Manager no cost (AB-OQ-12)', async () => {
    const res = await get(`/reports/wastage?${PERIOD}`, managerCookie);

    expect(res.statusCode).toBe(200);
    expect(res.body).not.toMatch(/costPaise|pctOfSales/);
    expect(WastageReport.parse(res.json()).totals).toEqual({ entries: 4 });
  });

  it('is empty for a period without wastage', async () => {
    const report = WastageReport.parse(
      (await get('/reports/wastage?from=2026-11-01&to=2026-11-01')).json(),
    );

    expect(report).toMatchObject({
      totals: { costPaise: 0, entries: 0, pctOfSales: null },
      topItem: null,
      topReason: null,
      products: [],
    });
  });
});

describe('report periods (04 §C.9)', () => {
  it('refuses a day after today, a period back to front and one over 92 days', async () => {
    const fieldErrors = async (query: string) => {
      const res = await get(`/reports/daily-sales?${query}`);
      expect(res.statusCode).toBe(400);
      return ErrorEnvelope.parse(res.json()).error.details?.fieldErrors;
    };

    expect(await fieldErrors('from=2026-12-01&to=2026-12-03')).toEqual({
      to: 'Refresh and try again.',
    });
    expect(await fieldErrors('from=2026-12-02&to=2026-12-01')).toEqual({
      to: 'Refresh and try again.',
    });
    expect(await fieldErrors('from=2026-08-31&to=2026-12-01')).toEqual({
      from: 'Pick a shorter period.',
    });
  });
});
