import { BillDetailResponse, BillsResponse, ReprintResponse } from '@vp/admin-contracts';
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
import { createBill, reduceBill, signIn } from '../../../test/helpers/pos-factories';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

// Invoices and the Billing history (04 §C.7 #31–#33) over real POS rows, written as the POS role.

const TODAY = '2026-12-02';
let tdb: TestDb;
let app: FastifyInstance;
let cookie: string;
let shop: Awaited<ReturnType<typeof seed>>;

/**
 * Counter 1 / Pooja: a cash bill (Meena, 98200 11111) that Ravi reduced on Counter 2 with ₹20 back,
 * and a UPI bill. Counter 2 / Ravi: a voided bill. Yesterday: one more bill of Pooja's.
 */
async function seed() {
  const db = tdb.db;
  const categories = await productCategories(db);
  const tomato = await createProduct(db, { categoryId: categories.vegetables, name: 'Tomato' });
  const onion = await createProduct(db, { categoryId: categories.vegetables, name: 'Onion' });
  const pooja = await createCashier(db, { pin: '1111', name: 'Pooja Sharma' });
  const ravi = await createCashier(db, { pin: '2222', name: 'Ravi Kumar' });
  const c1 = await createTerminal(db);
  const c2 = await createTerminal(db);
  const s1 = await signIn(tdb, c1.id, pooja.id, new Date(`${TODAY}T03:00:00Z`));
  const s2 = await signIn(tdb, c2.id, ravi.id, new Date(`${TODAY}T03:00:00Z`));
  const line = (p: { id: number }, name: string, pricePaise: number, qtyMilli: number) => ({
    productId: p.id,
    name,
    unit: 'kg',
    pricePaise,
    qtyMilli,
  });

  const yesterday = await createBill(tdb, {
    terminalId: c1.id,
    cashierId: pooja.id,
    sessionId: s1.id,
    businessDate: '2026-12-01',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    lines: [line(tomato, 'Tomato', 4_000, 1_000)],
  });
  const edited = await createBill(tdb, {
    terminalId: c1.id,
    cashierId: pooja.id,
    sessionId: s1.id,
    businessDate: TODAY,
    createdAt: new Date(`${TODAY}T05:00:00Z`),
    customerName: 'Meena Joshi',
    customerMobile: '9820011111',
    lines: [line(tomato, 'Tomato', 4_000, 1_500), line(onion, 'Onion', 3_000, 1_000)],
  });
  const upi = await createBill(tdb, {
    terminalId: c1.id,
    cashierId: pooja.id,
    sessionId: s1.id,
    businessDate: TODAY,
    createdAt: new Date(`${TODAY}T06:00:00Z`),
    mode: 'upi',
    lines: [line(onion, 'Onion', 3_000, 2_000)],
  });
  const voided = await createBill(tdb, {
    terminalId: c2.id,
    cashierId: ravi.id,
    sessionId: s2.id,
    businessDate: TODAY,
    createdAt: new Date(`${TODAY}T07:00:00Z`),
    status: 'voided',
    lines: [line(onion, 'Onion', 3_000, 1_000)],
  });
  // ₹90 (1.5 kg) → ₹70 (1 kg tomato): ₹20 back in cash, credit note VP-R-2627-000004.
  await reduceBill(tdb, {
    billId: edited.id,
    terminalId: c2.id,
    cashierId: ravi.id,
    businessDate: TODAY,
    at: new Date(`${TODAY}T08:00:00Z`),
    qtyMilli: 500,
    mode: 'cash',
    cnNo: 'VP-R-2627-000004',
  });
  const short = async (id: number) =>
    (
      await db
        .selectFrom('staff.cashiers')
        .select('short_name')
        .where('id', '=', id)
        .executeTakeFirstOrThrow()
    ).short_name;
  return {
    pooja: { ...pooja, short: await short(pooja.id) },
    ravi: { ...ravi, short: await short(ravi.id) },
    c1,
    c2,
    yesterday,
    edited,
    upi,
    voided,
  };
}

beforeEach(async () => {
  tdb = await openTestDb({ withPos: true });
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(`${TODAY}T09:00:00.000Z`) });
  cookie = await loginCookie(app, (await createAdminUser(tdb.db)).mobile); // a Manager may read
  shop = await seed();
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const list = async (query: Record<string, string | string[]> = {}) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const v of Array.isArray(value) ? value : [value]) params.append(key, v);
  }
  const res = await app.inject({
    method: 'GET',
    url: `/api/admin/v1/bills?${params.toString()}`,
    headers: { cookie },
  });
  return res;
};
const billNos = async (query: Record<string, string | string[]> = {}) =>
  BillsResponse.parse((await list(query)).json()).items.map((b) => b.billNo);

describe('GET /bills (04 #31)', () => {
  it('lists newest first with stored amounts, net per mode and the line count', async () => {
    const body = BillsResponse.parse((await list({ from: TODAY, to: TODAY })).json());

    expect(body.items.map((b) => b.billNo)).toEqual([
      shop.voided.bill_no,
      shop.upi.bill_no,
      shop.edited.bill_no,
    ]);
    expect(body.items[2]).toEqual({
      billNo: shop.edited.bill_no,
      createdAt: `${TODAY}T05:00:00.000Z`,
      businessDate: TODAY,
      status: 'edited',
      rev: 2,
      terminal: { code: shop.c1.code, name: shop.c1.name },
      cashier: { code: shop.pooja.code, shortName: shop.pooja.short },
      customerName: 'Meena Joshi',
      customerMobile: '9820011111',
      itemCount: 2,
      payments: { cashNetPaise: 7_000, upiNetPaise: 0, creditNetPaise: 0 },
      totalPaise: 7_000,
    });
    expect(body.summary).toEqual({
      bills: 2, // the voided bill is left out
      salesPaise: 13_000,
      cashNetPaise: 10_000, // ₹90 − ₹20 back, plus the voided bill's ₹30 sale (never refunded here)
      upiNetPaise: 6_000,
      udhaarPaise: 0,
      editCount: 1,
      refundedPaise: 2_000,
    });
    expect(body.nextCursor).toBeNull();
  });

  it('filters by status (repeatable), counter, cashier and dates', async () => {
    expect(await billNos({ status: 'edited' })).toEqual([shop.edited.bill_no]);
    expect(await billNos({ status: ['completed', 'voided'], from: TODAY })).toEqual([
      shop.voided.bill_no,
      shop.upi.bill_no,
    ]);
    expect(await billNos({ terminal: shop.c2.code })).toEqual([shop.voided.bill_no]);
    expect(await billNos({ cashier: shop.pooja.code, to: '2026-12-01' })).toEqual([
      shop.yesterday.bill_no,
    ]);
  });

  it('searches the bill number, the customer name and, with 3+ digits, the mobile', async () => {
    expect(await billNos({ q: 'meena' })).toEqual([shop.edited.bill_no]);
    expect(await billNos({ q: shop.upi.bill_no.slice(-6).toLowerCase() })).toEqual([
      shop.upi.bill_no,
    ]);
    expect(await billNos({ q: '98200 111' })).toEqual([shop.edited.bill_no]);
    expect(await billNos({ q: '98' })).toEqual([]); // 2 digits: not a mobile search
  });

  it('pages with an opaque cursor; the summary stays the whole filter', async () => {
    const first = BillsResponse.parse((await list({ limit: '2' })).json());
    const second = BillsResponse.parse(
      (await list({ limit: '2', cursor: first.nextCursor ?? '' })).json(),
    );

    expect(first.items).toHaveLength(2);
    expect(second.items.map((b) => b.billNo)).toEqual([
      shop.edited.bill_no,
      shop.yesterday.bill_no,
    ]);
    expect(second.nextCursor).toBeNull();
    expect(second.summary).toEqual(first.summary);
    expect((await list({ cursor: 'not-a-cursor' })).statusCode).toBe(400);
  });

  it('adds each bill’s edit history with include=edits', async () => {
    const body = BillsResponse.parse((await list({ status: 'edited', include: 'edits' })).json());

    expect(body.items[0]?.edits).toEqual([
      {
        toRev: 2,
        at: `${TODAY}T08:00:00.000Z`,
        editor: { code: shop.ravi.code, shortName: shop.ravi.short },
        terminalCode: shop.c2.code,
        removed: [{ productName: 'Tomato', unit: 'kg', qtyMilli: 500 }],
        added: [],
        fromTotalPaise: 9_000,
        toTotalPaise: 7_000,
        deltaPaise: -2_000,
        settlementMode: 'cash',
        creditNoteNo: 'VP-R-2627-000004',
        approverName: null,
        reason: 'Wrong quantity',
      },
    ]);
    expect(BillsResponse.parse((await list()).json()).items[0]?.edits).toBeUndefined();
  });

  it('refuses dates the wrong way round and an unknown status', async () => {
    expect((await list({ from: TODAY, to: '2026-12-01' })).statusCode).toBe(400);
    expect((await list({ status: 'online' })).statusCode).toBe(400);
  });
});

describe('GET /bills/{billNo} (04 #32)', () => {
  it('has the current lines, every payment and credit note, and "WAS ₹X"', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/bills/${shop.edited.bill_no}`,
      headers: { cookie },
    });

    expect(res.statusCode).toBe(200);
    const body = BillDetailResponse.parse(res.json());
    expect(body.lines.map((l) => [l.lineNo, l.productName, l.qtyMilli, l.amountPaise])).toEqual([
      [1, 'Tomato', 1_000, 4_000],
      [2, 'Onion', 1_000, 3_000],
    ]);
    expect(body).toMatchObject({
      subtotalPaise: 7_000,
      roundOffPaise: 0,
      totalPaise: 7_000,
      firstTotalPaise: 9_000,
      latestCreditNoteNo: 'VP-R-2627-000004',
      cashier: { code: shop.pooja.code, shortName: shop.pooja.short, name: 'Pooja Sharma' },
      terminal: { code: shop.c1.code },
      reprintCount: 0,
    });
    expect(body.bill.edits).toHaveLength(1);
    expect(body.payments.map((p) => [p.rev, p.direction, p.mode, p.amountPaise])).toEqual([
      [1, 'sale', 'cash', 9_000],
      [2, 'refund', 'cash', 2_000],
    ]);
    expect(body.creditNotes).toEqual([
      {
        cnNo: 'VP-R-2627-000004',
        amountPaise: 2_000,
        mode: 'cash',
        createdAt: `${TODAY}T08:00:00.000Z`,
      },
    ]);
  });

  it('a bill never edited has no "WAS" and no credit note; an unknown one is 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/bills/${shop.upi.bill_no}`,
      headers: { cookie },
    });
    const body = BillDetailResponse.parse(res.json());

    expect(body).toMatchObject({
      firstTotalPaise: null,
      latestCreditNoteNo: null,
      creditNotes: [],
    });
    expect(body.bill.edits).toEqual([]);
    const missing = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/bills/VP-C-2627-999999',
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('POST /bills/{billNo}/reprints (04 #33)', () => {
  const reprint = (billNo: string) =>
    app.inject({
      method: 'POST',
      url: `/api/admin/v1/bills/${billNo}/reprints`,
      headers: { ...CLIENT_HEADERS, cookie },
    });

  it('allows 30 reprints a minute per user (04 §E.8)', async () => {
    for (let i = 0; i < 30; i += 1) {
      expect((await reprint(shop.upi.bill_no)).statusCode).toBe(201);
    }
    const refused = await reprint(shop.upi.bill_no);

    expect(refused.statusCode).toBe(429);
    expect(ErrorEnvelope.parse(refused.json()).error.code).toBe('RATE_LIMITED');
  });

  it('records each reprint in the audit log and changes nothing else', async () => {
    const before = await tdb.db.selectFrom('platform.app_events').select('seq').execute();

    const first = await reprint(shop.upi.bill_no);
    const second = await reprint(shop.upi.bill_no);

    expect(first.statusCode).toBe(201);
    expect(ReprintResponse.parse(second.json())).toEqual({
      billNo: shop.upi.bill_no,
      reprintCount: 2,
    });
    const audits = await tdb.db
      .selectFrom('platform.audit_log')
      .select(['entity_type', 'entity_id'])
      .where('action', '=', 'bill.reprint')
      .execute();
    expect(audits).toEqual([
      { entity_type: 'bill', entity_id: shop.upi.bill_no },
      { entity_type: 'bill', entity_id: shop.upi.bill_no },
    ]);
    expect(await tdb.db.selectFrom('platform.app_events').select('seq').execute()).toHaveLength(
      before.length,
    );
    const detail = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/bills/${shop.upi.bill_no}`,
      headers: { cookie },
    });
    expect(BillDetailResponse.parse(detail.json()).reprintCount).toBe(2);
  });

  it('is 404 for an unknown bill', async () => {
    expect((await reprint('VP-C-2627-999999')).statusCode).toBe(404);
  });
});
