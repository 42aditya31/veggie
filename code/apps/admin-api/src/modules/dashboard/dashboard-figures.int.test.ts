import { randomUUID } from 'node:crypto';

import {
  DashboardSummaryResponse,
  MoneyFlowResponse,
  SalesByHourResponse,
  TopProductsResponse,
} from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  createCustomer,
  createExpense,
  createProduct,
  createTerminal,
  expenseCategories,
  productCategories,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { createBill, signIn } from '../../../test/helpers/pos-factories';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

// The Dashboard's figures (04 §C.2 #4, #6–#8) over real POS bills, expenses and stock.

const TODAY = '2026-12-02';
const YESTERDAY = '2026-12-01';
let tdb: TestDb;
let app: FastifyInstance;
let ownerCookie: string;
let managerCookie: string;
let shop: Awaited<ReturnType<typeof seed>>;

/**
 * Catalogue: Tomato ₹30 → ₹40 (10 kg, tracked), Onion ₹20 → ₹30 (0 kg): Σ price ₹70, Σ cost ₹50.
 * Today: Tomato 2 kg cash ₹80 at 10:00 IST, Onion 1 kg UPI ₹30 at 06:00 IST, Onion 2 kg cash ₹60
 * at 20:30 IST, a voided ₹40 bill; 1 kg Tomato spoiled; ₹25 udhaar received; ₹30 + ₹10 paid out,
 * ₹50 bill unpaid. Yesterday: ₹100 of sales and ₹20 paid out.
 */
async function seed() {
  const db = tdb.db;
  const owner = await createAdminUser(db, { role: 'owner' });
  const manager = await createAdminUser(db, { role: 'manager' });
  ownerCookie = await loginCookie(app, owner.mobile);
  managerCookie = await loginCookie(app, manager.mobile);
  const categories = await productCategories(db);
  const tomato = await createProduct(db, {
    categoryId: categories.vegetables,
    name: 'Tomato',
    costPaise: 3_000,
    pricePaise: 4_000,
    onHandMilli: 10_000,
  });
  const onion = await createProduct(db, {
    categoryId: categories.vegetables,
    name: 'Onion',
    costPaise: 2_000,
    pricePaise: 3_000,
  });
  const cashier = await createCashier(db, { pin: '1111' });
  const counter = await createTerminal(db);
  const session = await signIn(tdb, counter.id, cashier.id, new Date(`${YESTERDAY}T03:00:00Z`));
  const bill = (
    date: string,
    at: string,
    p: { id: number },
    name: string,
    pricePaise: number,
    qtyMilli: number,
    extra: object = {},
  ) =>
    createBill(tdb, {
      terminalId: counter.id,
      cashierId: cashier.id,
      sessionId: session.id,
      businessDate: date,
      createdAt: new Date(at),
      lines: [{ productId: p.id, name, unit: 'kg', pricePaise, qtyMilli }],
      ...extra,
    });
  await bill(YESTERDAY, `${YESTERDAY}T06:00:00Z`, tomato, 'Tomato', 4_000, 2_500);
  await bill(TODAY, `${TODAY}T04:30:00Z`, tomato, 'Tomato', 4_000, 2_000);
  await bill(TODAY, `${TODAY}T00:30:00Z`, onion, 'Onion', 3_000, 1_000, { mode: 'upi' });
  await bill(TODAY, `${TODAY}T15:00:00Z`, onion, 'Onion', 3_000, 2_000);
  await bill(TODAY, `${TODAY}T05:00:00Z`, tomato, 'Tomato', 4_000, 1_000, {
    status: 'voided',
    unpaid: true,
  });

  const send = (url: string, payload: object) =>
    app.inject({
      method: 'POST',
      url: `/api/admin/v1${url}`,
      headers: { ...CLIENT_HEADERS, cookie: ownerCookie, 'idempotency-key': randomUUID() },
      payload,
    });
  const wasted = await send('/stock/wastage', {
    productId: tomato.id,
    qtyMilli: 1_000,
    reason: 'spoiled',
  });
  expect(wasted.statusCode, wasted.body).toBe(201);
  const customer = await createCustomer(db, { udhaarDuePaise: 10_000 });
  const paid = await send(`/customers/${String(customer.id)}/udhaar-receipts`, {
    amountPaise: 2_500,
  });
  expect(paid.statusCode).toBe(201);

  const cats = await expenseCategories(db);
  const expense = { enteredByUserId: owner.id };
  await createExpense(db, { ...expense, categoryId: cats.tea, date: TODAY, amountPaise: 3_000 });
  await createExpense(db, {
    ...expense,
    categoryId: cats.repairs,
    date: TODAY,
    amountPaise: 1_000,
  });
  await createExpense(db, {
    ...expense,
    categoryId: cats.tea,
    date: YESTERDAY,
    amountPaise: 2_000,
  });
  await createExpense(db, {
    ...expense,
    categoryId: cats.rent,
    date: TODAY,
    amountPaise: 5_000,
    status: 'unpaid',
  });
  return { tomato, onion, cats };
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
const summary = async (range: string, cookie = ownerCookie) =>
  DashboardSummaryResponse.parse((await get(`/dashboard/summary?range=${range}`, cookie)).json());

describe('GET /dashboard/summary (04 #4)', () => {
  it('adds up today for the owner, compared with yesterday', async () => {
    const day = await summary('today');

    expect(day).toMatchObject({
      range: 'today',
      from: TODAY,
      to: TODAY,
      businessDate: TODAY,
      sales: { valuePaise: 17_000, bills: 3, deltaPct: 70, compare: 'yesterday' },
      expensesPaid: {
        valuePaise: 4_000,
        payments: 2,
        deltaPct: 100,
        compareFrom: YESTERDAY,
        compareTo: YESTERDAY,
      },
      netCashPaise: 13_000,
      udhaarReceivedPaise: 2_500,
      // Σ price ₹70, Σ cost ₹50: 2/7 of ₹170.
      estGrossProfit: { valuePaise: 4_857, gpPct: 29 },
      paymentSplit: { cashPaise: 14_000, upiPaise: 3_000, udhaarPaise: 0, collectedPaise: 17_000 },
    });
    expect(day.strip).toEqual({
      averageBillPaise: 5_667,
      udhaarOutstandingPaise: 7_500,
      billsToPayPaise: 5_000,
      salaryStillToPayPaise: 0,
      staffAdvancesPaise: 0,
      stockValueAtCostPaise: 27_000,
      wastageTodayPaise: 3_000,
      customersWithUdhaar: 1,
    });
    expect(day.quickActions).toMatchObject({ productsTotal: 2, lowStockCount: 1 });
    expect(day.expensesByCategory).toEqual([
      expect.objectContaining({ categoryId: shop.cats.tea, paidPaise: 3_000, sharePct: 75 }),
      expect.objectContaining({ categoryId: shop.cats.repairs, paidPaise: 1_000, sharePct: 25 }),
    ]);
  });

  it('leaves the owner’s figures out for the Manager', async () => {
    const day = await summary('today', managerCookie);

    expect(day).not.toHaveProperty('estGrossProfit');
    expect(Object.keys(day.strip).sort()).toEqual([
      'averageBillPaise',
      'billsToPayPaise',
      'customersWithUdhaar',
      'staffAdvancesPaise',
      'udhaarOutstandingPaise',
    ]);
    expect(day.sales.valuePaise).toBe(17_000);
  });

  it('compares 7 days with the 7 before, and this month’s expenses with the same days last month', async () => {
    const week = await summary('last_7_days');
    expect(week).toMatchObject({
      from: '2026-11-26',
      to: TODAY,
      sales: { valuePaise: 27_000, bills: 4, deltaPct: null, compare: 'last_week' },
      expensesPaid: { compareFrom: '2026-11-19', compareTo: '2026-11-25' },
    });

    const month = await summary('this_month');
    expect(month).toMatchObject({
      from: '2026-12-01',
      to: TODAY,
      sales: { valuePaise: 27_000, deltaPct: null, compare: null },
      expensesPaid: { valuePaise: 6_000, compareFrom: '2026-11-01', compareTo: '2026-11-02' },
    });
  });
});

describe('GET /dashboard/top-products, /sales-by-hour, /money-flow (04 #6–#8)', () => {
  it('ranks the day’s products by amount', async () => {
    const res = await get(`/dashboard/top-products?date=${TODAY}`);

    expect(TopProductsResponse.parse(res.json()).items).toEqual([
      {
        rank: 1,
        productId: shop.onion.id,
        name: 'Onion',
        unit: 'kg',
        qtyMilli: 3_000,
        amountPaise: 9_000,
      },
      {
        rank: 2,
        productId: shop.tomato.id,
        name: 'Tomato',
        unit: 'kg',
        qtyMilli: 2_000,
        amountPaise: 8_000,
      },
    ]);
    expect((await get('/dashboard/top-products?date=2026-12-03')).statusCode).toBe(400);
  });

  it('puts sales in 14 IST hours, early ones at 7 and late ones at 20', async () => {
    const { slots } = SalesByHourResponse.parse((await get('/dashboard/sales-by-hour')).json());

    expect(slots.map((s) => s.hour)).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect(slots.filter((s) => s.salesPaise > 0)).toEqual([
      { hour: 7, salesPaise: 3_000 },
      { hour: 10, salesPaise: 8_000 },
      { hour: 20, salesPaise: 6_000 },
    ]);
  });

  it('shows 7 days of money in and out, marking the days of the range', async () => {
    const flow = MoneyFlowResponse.parse((await get('/dashboard/money-flow?range=today')).json());

    expect(flow.days).toHaveLength(7);
    expect(flow.days.at(0)).toEqual({
      date: '2026-11-26',
      salesPaise: 0,
      expensesPaidPaise: 0,
      inRange: false,
    });
    expect(flow.days.slice(-2)).toEqual([
      { date: YESTERDAY, salesPaise: 10_000, expensesPaidPaise: 2_000, inRange: false },
      { date: TODAY, salesPaise: 17_000, expensesPaidPaise: 4_000, inRange: true },
    ]);
    expect(flow.totals).toEqual({
      moneyInPaise: 27_000,
      moneyOutPaise: 6_000,
      leftOverPaise: 21_000,
    });

    const month = MoneyFlowResponse.parse(
      (await get('/dashboard/money-flow?range=this_month')).json(),
    );
    expect(month.days.map((d) => [d.date, d.inRange])).toEqual([
      [YESTERDAY, true],
      [TODAY, true],
    ]);
  });
});
