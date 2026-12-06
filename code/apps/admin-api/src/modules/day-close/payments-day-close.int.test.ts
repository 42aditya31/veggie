import { randomUUID } from 'node:crypto';

import {
  ApproveDayCloseResponse,
  DayCloseResponse,
  PaymentsSummaryResponse,
  UpiReceiptsResponse,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  createCustomer,
  createDayClose,
  createProduct,
  createTerminal,
  productCategories,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { createBill, reduceBill, signIn } from '../../../test/helpers/pos-factories';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

// Payments and day close (04 §C.8 #34–#37) over real POS payments, written as the POS role.

const TODAY = '2026-12-02';
const YESTERDAY = '2026-12-01';
const NO_NOTES = {
  '500': 0,
  '200': 0,
  '100': 0,
  '50': 0,
  '20': 0,
  '10': 0,
  '5': 0,
  '2': 0,
  '1': 0,
};
/** ₹2,000 float + ₹120 expected today = ₹2,120. */
const EXACT = { ...NO_NOTES, '500': 4, '100': 1, '20': 1 };

let tdb: TestDb;
let app: FastifyInstance;
let owner: { id: number; mobile: string; name: string };
let manager: { id: number; mobile: string; name: string };
let ownerCookie: string;
let managerCookie: string;

/**
 * Today: a ₹90 cash bill reduced by ₹20 (cash back), a ₹60 UPI bill, and ₹50 udhaar paid in cash
 * at the Admin → cash ₹120, UPI ₹60. Yesterday: a ₹40 cash bill.
 */
async function seed() {
  const db = tdb.db;
  const categories = await productCategories(db);
  const tomato = await createProduct(db, { categoryId: categories.vegetables, name: 'Tomato' });
  const cashier = await createCashier(db, { pin: '1111' });
  const counter = await createTerminal(db);
  const session = await signIn(tdb, counter.id, cashier.id, new Date(`${YESTERDAY}T03:00:00Z`));
  const bill = (businessDate: string, at: string, qtyMilli: number, mode?: 'cash' | 'upi') =>
    createBill(tdb, {
      terminalId: counter.id,
      cashierId: cashier.id,
      sessionId: session.id,
      businessDate,
      createdAt: new Date(`${businessDate}T${at}:00Z`),
      lines: [{ productId: tomato.id, name: 'Tomato', unit: 'kg', pricePaise: 4_000, qtyMilli }],
      ...(mode === undefined ? {} : { mode }),
    });
  await bill(YESTERDAY, '10:00', 1_000);
  const cash = await bill(TODAY, '04:00', 2_250);
  const upi = await bill(TODAY, '05:00', 1_500, 'upi');
  await reduceBill(tdb, {
    billId: cash.id,
    terminalId: counter.id,
    cashierId: cashier.id,
    businessDate: TODAY,
    at: new Date(`${TODAY}T05:30:00Z`),
    qtyMilli: 500,
    mode: 'cash',
    cnNo: 'VP-R-2627-000009',
  });
  const customer = await createCustomer(db, { udhaarDuePaise: 10_000 });
  const paid = await app.inject({
    method: 'POST',
    url: `/api/admin/v1/customers/${String(customer.id)}/udhaar-receipts`,
    headers: { ...CLIENT_HEADERS, cookie: ownerCookie, 'idempotency-key': randomUUID() },
    payload: { amountPaise: 5_000 },
  });
  expect(paid.statusCode).toBe(201);
  const billNo = async (id: number) =>
    (
      await db
        .selectFrom('sales.bills')
        .select('bill_no')
        .where('id', '=', id)
        .executeTakeFirstOrThrow()
    ).bill_no;
  return { cashBillNo: await billNo(cash.id), upiBillNo: await billNo(upi.id) };
}

beforeEach(async () => {
  tdb = await openTestDb({ withPos: true });
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(`${TODAY}T06:00:00.000Z`) });
  owner = await createAdminUser(tdb.db, { role: 'owner' });
  manager = await createAdminUser(tdb.db, { role: 'manager' });
  ownerCookie = await loginCookie(app, owner.mobile);
  managerCookie = await loginCookie(app, manager.mobile);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const get = (url: string) =>
  app.inject({
    method: 'GET',
    url: `/api/admin/v1${url}`,
    headers: { ...CLIENT_HEADERS, cookie: managerCookie },
  });
const approve = (payload: object, key: string = randomUUID()) =>
  app.inject({
    method: 'POST',
    url: '/api/admin/v1/day-closes',
    headers: { ...CLIENT_HEADERS, cookie: managerCookie, 'idempotency-key': key },
    payload,
  });
const reopen = (date: string) =>
  app.inject({
    method: 'POST',
    url: `/api/admin/v1/day-closes/${date}/reopen`,
    headers: { ...CLIENT_HEADERS, cookie: ownerCookie },
    payload: {},
  });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const body = (denominations: object, differenceReason?: string) => ({
  businessDate: TODAY,
  openingFloatPaise: 200_000,
  denominations,
  ...(differenceReason === undefined ? {} : { differenceReason }),
});

describe('GET /payments/summary and /payments/upi-receipts (04 #34, #35)', () => {
  it('adds up the day: cash net with udhaar received, UPI net, and the UPI id', async () => {
    await seed();

    const res = await get('/payments/summary');

    expect(res.statusCode).toBe(200);
    expect(PaymentsSummaryResponse.parse(res.json())).toEqual({
      businessDate: TODAY,
      cashPaise: 12_000,
      upiPaise: 6_000,
      totalCollectedPaise: 18_000,
      udhaarGivenPaise: 0,
      udhaarCashReceivedPaise: 5_000,
      upiId: expect.any(String) as string,
    });
    const yesterday = PaymentsSummaryResponse.parse(
      (await get(`/payments/summary?date=${YESTERDAY}`)).json(),
    );
    expect(yesterday).toMatchObject({ businessDate: YESTERDAY, cashPaise: 4_000, upiPaise: 0 });
  });

  it('lists the UPI money in, newest first, with the bill number as the reference', async () => {
    const { upiBillNo } = await seed();

    const res = await get(`/payments/upi-receipts?date=${TODAY}`);

    expect(res.statusCode).toBe(200);
    expect(UpiReceiptsResponse.parse(res.json())).toEqual({
      items: [
        {
          billNo: upiBillNo,
          at: `${TODAY}T05:00:00.000Z`,
          amountPaise: 6_000,
          direction: 'sale',
        },
      ],
      summary: { count: 1, totalPaise: 6_000 },
    });
    expect(
      UpiReceiptsResponse.parse((await get('/payments/upi-receipts?date=2026-11-01')).json()),
    ).toEqual({ items: [], summary: { count: 0, totalPaise: 0 } });
  });

  it('refuses a date that is not a date', async () => {
    expect((await get('/payments/summary?date=02-12-2026')).statusCode).toBe(400);
  });
});

describe('GET /day-closes/{date} (04 #36)', () => {
  it('shows an open day: what to count against and a ₹2,000 float', async () => {
    await seed();

    const res = await get(`/day-closes/${TODAY}`);

    expect(res.statusCode).toBe(200);
    expect(DayCloseResponse.parse(res.json())).toEqual({
      businessDate: TODAY,
      status: 'open',
      expected: {
        cashSalesPaise: 9_000,
        cashCollectsPaise: 0,
        cashRefundsPaise: 2_000,
        udhaarCashReceiptsPaise: 5_000,
        expectedExcludingFloatPaise: 12_000,
      },
      suggestedOpeningFloatPaise: 200_000,
      close: null,
      version: null,
    });
  });

  it('suggests the float of the latest earlier close', async () => {
    await createDayClose(tdb.db, {
      businessDate: '2026-11-29',
      approvedByUserId: owner.id,
      openingFloatPaise: 100_000,
    });
    await createDayClose(tdb.db, {
      businessDate: '2026-11-30',
      approvedByUserId: owner.id,
      openingFloatPaise: 150_000,
    });

    const day = DayCloseResponse.parse((await get(`/day-closes/${TODAY}`)).json());

    expect(day.suggestedOpeningFloatPaise).toBe(150_000);
  });

  it('refuses a day after today', async () => {
    const res = await get('/day-closes/2026-12-03');

    expect(res.statusCode).toBe(400);
    expect(errorOf(res).details?.fieldErrors).toEqual({ date: 'Refresh and try again.' });
  });
});

describe('POST /day-closes (04 #37)', () => {
  it('closes a perfect day as the Manager, then shows it frozen', async () => {
    await seed();

    const res = await approve(body(EXACT));

    expect(res.statusCode).toBe(201);
    expect(ApproveDayCloseResponse.parse(res.json())).toEqual({
      status: 'closed',
      openingFloatPaise: 200_000,
      expectedCashPaise: 212_000,
      countedCashPaise: 212_000,
      denominations: EXACT,
      differencePaise: 0,
      differenceReason: null,
      upiTotalPaise: 6_000,
      approvedBy: { id: manager.id, name: manager.name },
      approvedAt: `${TODAY}T06:00:00.000Z`,
      reopenedBy: null,
      reopenedAt: null,
      reopenReason: null,
    });
    const day = DayCloseResponse.parse((await get(`/day-closes/${TODAY}`)).json());
    expect(day.status).toBe('closed');
    expect(day.close?.countedCashPaise).toBe(212_000);
    expect(day.version).toEqual(expect.any(Number));
    const event = await tdb.db
      .selectFrom('platform.app_events')
      .select(['text', 'payload'])
      .where('type', '=', 'day_close.changed')
      .where('entity_id', '=', TODAY)
      .executeTakeFirstOrThrow();
    expect(event).toEqual({ text: null, payload: { businessDate: TODAY, status: 'closed' } });
    const audit = await tdb.db
      .selectFrom('platform.audit_log')
      .select(['actor_id', 'before', 'after'])
      .where('action', '=', 'day_close.approve')
      .where('entity_id', '=', TODAY)
      .executeTakeFirstOrThrow();
    expect(audit).toMatchObject({
      actor_id: manager.id,
      before: null,
      after: { status: 'closed', differencePaise: 0 },
    });
  });

  it('needs a reason when the count is off, and keeps the one picked', async () => {
    await seed();
    const short = { ...EXACT, '20': 0 };

    const refused = await approve(body(short));
    expect(refused.statusCode).toBe(422);
    expect(errorOf(refused)).toMatchObject({
      code: 'DAY_CLOSE_REASON_REQUIRED',
      message: 'Reason for the difference (required)',
    });

    const res = await approve(body(short, 'counting_error'));
    expect(res.statusCode).toBe(201);
    expect(ApproveDayCloseResponse.parse(res.json())).toMatchObject({
      countedCashPaise: 210_000,
      differencePaise: -2_000,
      differenceReason: 'counting_error',
    });
    const row = await tdb.db
      .selectFrom('finance.day_closes')
      .select('difference_reason')
      .where('business_date', '=', TODAY)
      .executeTakeFirstOrThrow();
    expect(row.difference_reason).toBe('Counting error');
  });

  it('refuses a day already closed, and closes it again after the owner reopens it', async () => {
    await seed();
    expect((await approve(body(EXACT))).statusCode).toBe(201);

    const again = await approve(body(EXACT));
    expect(again.statusCode).toBe(409);
    expect(errorOf(again).code).toBe('DAY_ALREADY_CLOSED');

    expect((await reopen(TODAY)).statusCode).toBe(200);
    const reopened = DayCloseResponse.parse((await get(`/day-closes/${TODAY}`)).json());
    expect(reopened.status).toBe('reopened');

    const res = await approve(body({ ...EXACT, '1': 5 }, 'other'));
    expect(res.statusCode).toBe(201);
    expect(ApproveDayCloseResponse.parse(res.json())).toMatchObject({
      status: 'closed',
      differencePaise: 500,
      differenceReason: 'other',
      reopenedBy: { id: owner.id, name: owner.name },
      reopenedAt: `${TODAY}T06:00:00.000Z`,
    });
    const rows = await tdb.db
      .selectFrom('finance.day_closes')
      .select('status')
      .where('business_date', '=', TODAY)
      .execute();
    expect(rows).toEqual([{ status: 'closed' }]);
  });

  it('answers a repeated request once (Idempotency-Key)', async () => {
    await seed();
    const key = randomUUID();

    const first = await approve(body(EXACT), key);
    const second = await approve(body(EXACT), key);

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.json()).toEqual(first.json());
  });

  it('refuses a day after today, and counts that are not whole numbers', async () => {
    const later = await approve({ ...body(EXACT), businessDate: '2026-12-03' });
    expect(later.statusCode).toBe(400);
    expect(errorOf(later).details?.fieldErrors).toEqual({
      businessDate: 'Refresh and try again.',
    });
    expect((await approve(body({ ...EXACT, '5': -1 }))).statusCode).toBe(400);
  });

  it('closes an empty day with only the float', async () => {
    const res = await approve(body({ ...NO_NOTES, '500': 4 }));

    expect(res.statusCode).toBe(201);
    expect(ApproveDayCloseResponse.parse(res.json())).toMatchObject({
      expectedCashPaise: 200_000,
      differencePaise: 0,
      upiTotalPaise: 0,
    });
  });
});
