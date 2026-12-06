import { randomUUID } from 'node:crypto';

import {
  CustomerBillsResponse,
  CustomerDetailResponse,
  CustomerLedgerResponse,
  CustomersResponse,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  createCustomer,
  createProduct,
  createTerminal,
  productCategories,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { createBill, signIn } from '../../../test/helpers/pos-factories';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

// The customer directory and drawer (04 §C.6 #26–#29) over real POS bills.

const TODAY = '2026-12-02';
let tdb: TestDb;
let app: FastifyInstance;
let cookie: string;
let shop: Awaited<ReturnType<typeof seed>>;

/**
 * Meena (Udhaar, ₹1,200 due, 3 visits): a ₹90 cash bill, a ₹60 bill paid half by UPI and a voided
 * one; an opening balance of ₹1,700 and ₹500 paid at the Admin. Asha (Udhaar, ₹300 due) and Ravi
 * (no udhaar) have no bills.
 */
async function seed() {
  const db = tdb.db;
  const meena = await createCustomer(db, {
    name: 'Meena Joshi',
    mobile: '9820011111',
    tags: ['Counter', 'Udhaar'],
    udhaarDuePaise: 170_000,
    udhaarLimitPaise: 200_000,
    visits: 3,
    lastSeenAt: new Date(`${TODAY}T06:00:00Z`),
  });
  const ravi = await createCustomer(db, {
    name: 'ravi kumar',
    mobile: '9876500002',
    lastSeenAt: new Date('2026-12-01T06:00:00Z'),
  });
  const asha = await createCustomer(db, {
    name: 'Asha Rao',
    mobile: '9876500003',
    tags: ['Udhaar'],
    udhaarDuePaise: 30_000,
    lastSeenAt: new Date('2026-11-30T06:00:00Z'),
  });
  await db
    .insertInto('customers.udhaar_ledger')
    .values({
      customer_id: meena.id,
      entry_type: 'opening_balance',
      amount_paise: 170_000,
      description: 'Opening balance',
      business_date: '2026-11-01',
      created_at: new Date('2026-11-01T06:00:00Z'),
    })
    .execute();
  const paid = await app.inject({
    method: 'POST',
    url: `/api/admin/v1/customers/${String(meena.id)}/udhaar-receipts`,
    headers: { ...CLIENT_HEADERS, cookie, 'idempotency-key': randomUUID() },
    payload: { amountPaise: 50_000 },
  });
  expect(paid.statusCode).toBe(201);

  const categories = await productCategories(db);
  const tomato = await createProduct(db, { categoryId: categories.vegetables, name: 'Tomato' });
  const cashier = await createCashier(db, { pin: '1111' });
  const counter = await createTerminal(db);
  const session = await signIn(tdb, counter.id, cashier.id, new Date(`${TODAY}T03:00:00Z`));
  const bill = (at: string, qtyMilli: number, extra: object = {}) =>
    createBill(tdb, {
      terminalId: counter.id,
      cashierId: cashier.id,
      sessionId: session.id,
      businessDate: TODAY,
      createdAt: new Date(`${TODAY}T${at}:00Z`),
      customerId: meena.id,
      lines: [{ productId: tomato.id, name: 'Tomato', unit: 'kg', pricePaise: 4_000, qtyMilli }],
      ...extra,
    });
  const cash = await bill('04:00', 2_250);
  const split = await bill('05:00', 1_500, { upiPartPaise: 3_000 });
  const voided = await bill('05:30', 1_000, { status: 'voided' });
  return { meena, ravi, asha, cash, split, voided };
}

beforeEach(async () => {
  tdb = await openTestDb({ withPos: true });
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(`${TODAY}T06:00:00.000Z`) });
  const manager = await createAdminUser(tdb.db, { role: 'manager' });
  cookie = await loginCookie(app, manager.mobile);
  shop = await seed();
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const get = (url: string) =>
  app.inject({ method: 'GET', url: `/api/admin/v1${url}`, headers: { ...CLIENT_HEADERS, cookie } });
const list = async (query = '') =>
  CustomersResponse.parse((await get(`/customers${query}`)).json());
const names = (page: CustomersResponse) => page.items.map((c) => c.name);

describe('GET /customers (04 #26)', () => {
  it('lists the last seen first, with spend and the counts of everyone', async () => {
    const page = await list();

    expect(names(page)).toEqual(['Meena Joshi', 'ravi kumar', 'Asha Rao']);
    expect(page.items[0]).toEqual({
      id: shop.meena.id,
      name: 'Meena Joshi',
      mobile: '9820011111',
      pincode: '',
      tags: ['counter', 'udhaar'],
      visits: 3,
      lifetimeSpendPaise: 15_000,
      lastSeenAt: `${TODAY}T06:00:00.000Z`,
      udhaarDuePaise: 120_000,
      udhaarLimitPaise: 200_000,
    });
    expect(page.summary).toEqual({
      allCount: 3,
      udhaarCount: 2,
      udhaarOutstandingPaise: 150_000,
    });
    expect(page.nextCursor).toBeNull();
  });

  it('searches 3+ digits in the mobile and anything else in the name', async () => {
    expect(names(await list('?q=%2B91%2098200%2011111'))).toEqual(['Meena Joshi']);
    expect(names(await list('?q=98200%2011'))).toEqual(['Meena Joshi']);
    expect(names(await list('?q=RAVI'))).toEqual(['ravi kumar']);
    expect(names(await list('?q=98'))).toEqual([]);
    expect((await list('?q=98&filter=udhaar')).summary.allCount).toBe(3);
  });

  it('filters the Udhaar tag and orders by due or by name', async () => {
    expect(names(await list('?filter=udhaar'))).toEqual(['Meena Joshi', 'Asha Rao']);
    expect(names(await list('?sort=-udhaarDue'))).toEqual([
      'Meena Joshi',
      'Asha Rao',
      'ravi kumar',
    ]);
    expect(names(await list('?sort=name'))).toEqual(['Asha Rao', 'Meena Joshi', 'ravi kumar']);
  });

  it('pages with the cursor in every order', async () => {
    for (const sort of ['-lastSeenAt', '-udhaarDue', 'name']) {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const after: string = cursor === null ? '' : `&cursor=${cursor}`;
        const page = await list(`?sort=${sort}&limit=1${after}`);
        seen.push(...names(page));
        cursor = page.nextCursor;
      } while (cursor !== null);
      expect(seen, sort).toEqual(names(await list(`?sort=${sort}`)));
    }
  });

  it('refuses a cursor it did not make', async () => {
    const res = await get('/customers?cursor=nonsense');

    expect(res.statusCode).toBe(400);
    expect(ErrorEnvelope.parse(res.json()).error.details?.fieldErrors).toEqual({
      cursor: 'Refresh and try again.',
    });
  });
});

describe('GET /customers/{id} (04 #27)', () => {
  it('gives the stats and says whether there is a ledger', async () => {
    const meena = CustomerDetailResponse.parse(
      (await get(`/customers/${String(shop.meena.id)}`)).json(),
    );
    const ravi = CustomerDetailResponse.parse(
      (await get(`/customers/${String(shop.ravi.id)}`)).json(),
    );

    expect(meena.stats).toEqual({
      lifetimeSpendPaise: 15_000,
      udhaarDuePaise: 120_000,
      visits: 3,
      averageBillPaise: 5_000,
    });
    expect(meena.hasLedger).toBe(true);
    expect(ravi.hasLedger).toBe(false);
    expect((await get('/customers/999999999')).statusCode).toBe(404);
  });
});

describe('GET /customers/{id}/ledger (04 #28)', () => {
  it('runs the balance oldest first, with the receipt number', async () => {
    const res = await get(`/customers/${String(shop.meena.id)}/ledger`);

    expect(res.statusCode).toBe(200);
    const ledger = CustomerLedgerResponse.parse(res.json());
    expect(ledger.items.map((r) => [r.entryType, r.amountPaise, r.runningBalancePaise])).toEqual([
      ['opening_balance', 170_000, 170_000],
      ['payment', -50_000, 120_000],
    ]);
    expect(ledger.items[1]?.receiptCode).toMatch(/^VP-P-/);
    expect(ledger.items[0]).toMatchObject({ billNo: null, receiptCode: null });
    expect(ledger).toMatchObject({ limitPaise: 200_000, duePaise: 120_000 });
    expect((await get('/customers/999999999/ledger')).statusCode).toBe(404);
  });
});

describe('GET /customers/{id}/bills (04 #29)', () => {
  it('lists the bills newest first with how each was paid', async () => {
    const page = CustomerBillsResponse.parse(
      (await get(`/customers/${String(shop.meena.id)}/bills`)).json(),
    );

    expect(page.items).toEqual([
      {
        billNo: shop.voided.bill_no,
        createdAt: `${TODAY}T05:30:00.000Z`,
        totalPaise: 4_000,
        status: 'voided',
        modes: ['cash'],
      },
      {
        billNo: shop.split.bill_no,
        createdAt: `${TODAY}T05:00:00.000Z`,
        totalPaise: 6_000,
        status: 'completed',
        modes: ['cash', 'upi'],
      },
      {
        billNo: shop.cash.bill_no,
        createdAt: `${TODAY}T04:00:00.000Z`,
        totalPaise: 9_000,
        status: 'completed',
        modes: ['cash'],
      },
    ]);
    const first = CustomerBillsResponse.parse(
      (await get(`/customers/${String(shop.meena.id)}/bills?limit=2`)).json(),
    );
    const rest = CustomerBillsResponse.parse(
      (
        await get(
          `/customers/${String(shop.meena.id)}/bills?limit=2&cursor=${String(first.nextCursor)}`,
        )
      ).json(),
    );
    expect([...first.items, ...rest.items]).toEqual(page.items);
    expect(rest.nextCursor).toBeNull();
    expect((await get('/customers/999999999/bills')).statusCode).toBe(404);
  });
});
