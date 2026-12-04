import { CatalogResponse, SaleResponse } from '@vp/pos-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { type Fixtures, type Harness, openHarness, saleBody } from '../helpers/harness';

let h: Harness;
let fx: Fixtures;
let device: string;
let sid: string;

beforeAll(async () => {
  h = await openHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  fx = await h.reset();
  ({ device, sid } = await h.counter());
});

interface ErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}
const sell = (body: unknown) => h.call('POST', '/sales', { device, sid, body });

describe('GET /catalog (C.5)', () => {
  it('lists products without cost, with the OUT rule, and answers 304 for an unchanged ETag', async () => {
    const res = await h.call('GET', '/catalog', { device, sid });
    expect(res.statusCode).toBe(200);
    const body = CatalogResponse.parse(res.json());
    const byName = Object.fromEntries(body.products.map((p) => [p.name, p]));
    expect(byName.Tomato).toMatchObject({
      nameHi: 'Tamatar',
      onHandMilli: 18_500,
      out: false,
      trackStock: true,
    });
    expect(byName.Banana).toMatchObject({ onHandMilli: null, out: false });
    expect(byName.Coriander).toMatchObject({ out: true, nameHi: null });
    expect(res.body).not.toMatch(/cost|margin|mrp|mismatch/i);
    expect(res.headers['cache-control']).toBe('private, no-cache');

    const etag = String(res.headers.etag);
    const again = await h.call('GET', '/catalog', {
      device,
      sid,
      headers: { 'if-none-match': etag },
    });
    expect(again.statusCode).toBe(304);
  });

  it('needs a session', async () => {
    const res = await h.call('GET', '/catalog', { device });
    expect(res.statusCode).toBe(401);
  });
});

describe('GET /customers/lookup (C.6)', () => {
  it('finds up to 3 by digits anywhere, exact first, after a sale created the customer', async () => {
    await sell(saleBody(fx, { customer: { mobile: '9833344556', name: 'Asha Patil' } }));
    const res = await h.call('GET', '/customers/lookup?digits=3344', { device, sid });
    const { items } = res.json<{ items: { id: number }[] }>();
    expect(items).toHaveLength(1);
    expect(typeof items[0]?.id).toBe('number');
    expect(items[0]).toMatchObject({
      mobile: '9833344556',
      name: 'Asha Patil',
      nameIsPlaceholder: false,
      udhaarDuePaise: 0,
      exact: false,
    });
    expect((await h.call('GET', '/customers/lookup?digits=12', { device, sid })).statusCode).toBe(
      400,
    );
  });
});

describe('POST /sales (C.7)', () => {
  it('saves a bill with server totals, stock, customer and events', async () => {
    const res = await sell(saleBody(fx));
    expect(res.statusCode).toBe(201);
    const bill = SaleResponse.parse(res.json());
    expect(bill).toMatchObject({
      billNo: 'VP-C-2627-000001',
      status: 'completed',
      rev: 1,
      businessDate: '2026-12-04',
      subtotalPaise: 5000,
      roundOffPaise: 0,
      totalPaise: 5000,
      customer: { name: 'Walk-in', mobile: '9833344556' },
      payments: {
        cashTenderedPaise: 10_000,
        changePaise: 5000,
        net: [{ mode: 'cash', amountPaise: 5000 }],
      },
      replayed: false,
      nextBillNoPreview: 'VP-C-2627-000002',
    });
    expect(bill.lines[0]).toMatchObject({
      name: 'Tomato',
      nameHi: 'Tamatar',
      qtyMilli: 1250,
      amountPaise: 5000,
    });
    expect(res.headers.location).toBe('/api/pos/v1/bills/VP-C-2627-000001');

    const stock = await h.admin
      .selectFrom('inventory.stock_levels')
      .selectAll()
      .where('product_id', '=', fx.products.tomato)
      .executeTakeFirstOrThrow();
    expect(stock.on_hand_milli).toBe(17_250);
    const customer = await h.admin
      .selectFrom('customers.customers')
      .selectAll()
      .executeTakeFirstOrThrow();
    expect(customer).toMatchObject({
      name: 'Customer',
      name_is_placeholder: true,
      visits: 1,
      tags: ['Counter'],
    });
    const completed = await h.events('bill.completed');
    expect(completed[0]?.text).toBe('Counter bill ₹50 · POS-01');
    expect((await h.events('stock.changed')).length).toBe(1);
    expect((await h.events('customer.updated'))[0]?.payload).toEqual({
      customerId: customer.id,
      change: 'created',
    });
  });

  it('a repeated txn returns the same bill once (200, replayed)', async () => {
    const body = saleBody(fx);
    expect((await sell(body)).statusCode).toBe(201);
    const again = await sell(body);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ billNo: 'VP-C-2627-000001', replayed: true });
    expect(await h.admin.selectFrom('sales.bills').selectAll().execute()).toHaveLength(1);
    const customer = await h.admin
      .selectFrom('customers.customers')
      .select('visits')
      .executeTakeFirstOrThrow();
    expect(customer.visits).toBe(1);
  });

  it('rounds the total half up to the rupee and splits cash and UPI', async () => {
    // 1.237 kg × ₹40 = 4948 paise; the total rounds half up to ₹49 (4900), round off −48.
    const res = await sell(
      saleBody(fx, {
        lines: [
          {
            productId: fx.products.tomato,
            qtyMilli: 1237,
            unitPricePaise: 4000,
            entryMode: 'scale',
          },
        ],
        payment: { mode: 'split', cashPaise: 2000 },
        expectedTotalPaise: 4900,
      }),
    );
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      subtotalPaise: 4948,
      roundOffPaise: -48,
      totalPaise: 4900,
      payments: {
        net: [
          { mode: 'cash', amountPaise: 2000 },
          { mode: 'upi', amountPaise: 2900 },
        ],
        cashTenderedPaise: null,
      },
    });
  });

  it('keeps a real name and replaces a placeholder one', async () => {
    await sell(saleBody(fx));
    const second = await sell(saleBody(fx, { customer: { mobile: '9833344556', name: 'Asha' } }));
    expect(second.json()).toMatchObject({ customer: { name: 'Asha' } });
    const third = await sell(saleBody(fx, { customer: { mobile: '9833344556', name: 'Someone' } }));
    expect(third.json()).toMatchObject({ customer: { name: 'Asha' } });
    const c = await h.admin.selectFrom('customers.customers').selectAll().executeTakeFirstOrThrow();
    expect(c).toMatchObject({ name: 'Asha', visits: 3 });
  });

  it('may drive tracked stock negative and raises the mismatch flag once', async () => {
    const res = await sell(
      saleBody(fx, {
        lines: [
          {
            productId: fx.products.onion,
            qtyMilli: 1500,
            unitPricePaise: 3000,
            entryMode: 'scale',
          },
        ],
        expectedTotalPaise: 4500,
      }),
    );
    expect(res.statusCode).toBe(201);
    const level = await h.admin
      .selectFrom('inventory.stock_levels')
      .selectAll()
      .where('product_id', '=', fx.products.onion)
      .executeTakeFirstOrThrow();
    expect(level).toMatchObject({ on_hand_milli: -500, mismatch: true });
    expect((await h.events('stock.changed'))[0]?.payload).toMatchObject({
      mismatchRaised: [fx.products.onion],
    });
  });

  it.each([
    [
      'OUT product',
      { lines: [{ productId: 0, qtyMilli: 1000, unitPricePaise: 1000, entryMode: 'count' }] },
      422,
      'PRODUCT_UNAVAILABLE',
      'Coriander is out of stock',
    ],
    [
      'wrong expected total',
      { expectedTotalPaise: 4900 },
      422,
      'PAYMENT_MISMATCH',
      "Payment doesn't match the total.",
    ],
    [
      'cash short',
      { payment: { mode: 'cash', cashTenderedPaise: 4000 } },
      422,
      'PAYMENT_MISMATCH',
      "Payment doesn't match the total.",
    ],
    [
      'missing mobile',
      { customer: { mobile: '12345' } },
      400,
      'VALIDATION_FAILED',
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.',
    ],
    [
      'txn of another counter',
      { txn: 'POS-02-abcdef-abcd' },
      400,
      'VALIDATION_FAILED',
      'Something is wrong with this payment. Open payment again.',
    ],
    [
      'count line with a fraction',
      { lines: [{ productId: -1, qtyMilli: 1500, unitPricePaise: 6000, entryMode: 'count' }] },
      400,
      'VALIDATION_FAILED',
      'Something is wrong with this bill. Check the items.',
    ],
  ] as const)('refuses %s', async (_name, change, status, code, message) => {
    const lines =
      'lines' in change
        ? change.lines.map((l) => ({
            ...l,
            productId: l.productId === 0 ? fx.products.coriander : fx.products.banana,
          }))
        : undefined;
    const res = await sell(saleBody(fx, { ...change, ...(lines ? { lines } : {}) }));
    expect(res.statusCode).toBe(status);
    const { error } = res.json<ErrorBody>();
    expect(error).toMatchObject({ code, message });
    expect(await h.admin.selectFrom('sales.bills').selectAll().execute()).toHaveLength(0);
  });

  it('refuses a ₹0 bill', async () => {
    const res = await sell(
      saleBody(fx, {
        lines: [
          { productId: fx.products.tomato, qtyMilli: 10, unitPricePaise: 4000, entryMode: 'scale' },
        ],
        expectedTotalPaise: 0,
      }),
    );
    expect(res.json<ErrorBody>().error).toMatchObject({
      code: 'BILL_TOTAL_ZERO',
      message: 'Bill total is ₹0. Add an item or remove this one.',
    });
  });

  it('accepts a price changed within 30 minutes and refuses an older one (F5)', async () => {
    await h.admin
      .updateTable('catalog.products')
      .set({ price_paise: 4400 })
      .where('id', '=', fx.products.tomato)
      .execute();
    await h.admin
      .insertInto('catalog.price_history')
      .values({
        product_id: fx.products.tomato,
        price_paise: 4400,
        cost_paise: 2200,
        margin_pct: 100,
        business_date: '2026-12-04',
        source: 'daily_cost',
        created_at: new Date('2026-12-04T05:50:00.000Z'),
      })
      .execute();
    expect((await sell(saleBody(fx))).statusCode).toBe(201);

    h.clock.advance(31 * 60_000);
    const late = await sell(saleBody(fx));
    expect(late.statusCode).toBe(409);
    expect(late.json<ErrorBody>().error).toMatchObject({
      code: 'PRICE_CHANGED',
      message: 'Price of Tomato changed. Check the bill.',
      details: { productId: fx.products.tomato, currentPricePaise: 4400 },
    });
  });

  it('answers SESSION_ENDED when the counter is locked mid-payment', async () => {
    await h.admin
      .updateTable('staff.terminals')
      .set({ locked: true })
      .where('code', '=', 'POS-01')
      .execute();
    const res = await sell(saleBody(fx));
    expect(res.statusCode).toBe(401);
    expect(res.json<ErrorBody>().error.code).toBe('SESSION_ENDED');
  });

  it('GET /sales/{txn} finds a saved sale of this counter only', async () => {
    const body = saleBody(fx);
    await sell(body);
    const found = await h.call('GET', `/sales/${body.txn}`, { device, sid });
    expect(found.json()).toMatchObject({ billNo: 'VP-C-2627-000001' });
    expect((await h.call('GET', '/sales/POS-01-zzzzzz-zzzz', { device, sid })).statusCode).toBe(
      404,
    );
  });
});

describe('bills (C.9, C.10)', () => {
  it('lists with scopes, search, summary and keyset pages', async () => {
    for (let i = 0; i < 3; i += 1) {
      await sell(saleBody(fx));
      h.clock.advance(1000);
    }
    const two = await h.pair('POS-02');
    const poojaSid = await h.signIn(two, 'POS-02', 'pooja');
    await h.call('POST', '/sales', {
      device: two,
      sid: poojaSid,
      body: saleBody(fx, {
        txn: 'POS-02-abcdefg-wxyz',
        customer: { mobile: '9123456789', name: 'Meena' },
      }),
    });

    const mine = await h.call('GET', '/bills?limit=2', { device, sid });
    const page1 = mine.json<{
      items: { billNo: string; itemCount: number; paymentModes: string[] }[];
      nextCursor: string;
      summary: unknown;
      scopeCounts: unknown;
    }>();
    expect(page1.items.map((b) => b.billNo)).toEqual(['VP-C-2627-000003', 'VP-C-2627-000002']);
    expect(page1.items[0]).toMatchObject({ itemCount: 1, paymentModes: ['cash'] });
    expect(page1.summary).toEqual({ count: 3, totalPaise: 15_000 });
    expect(page1.scopeCounts).toEqual({ mine: 3, counter: 3, all: 4 });
    const page2 = await h.call('GET', `/bills?limit=2&cursor=${page1.nextCursor}`, { device, sid });
    expect(page2.json<{ items: { billNo: string }[]; nextCursor: null }>()).toMatchObject({
      items: [{ billNo: 'VP-C-2627-000001' }],
      nextCursor: null,
    });

    const search = await h.call('GET', '/bills?scope=all&q=meen', { device, sid });
    expect(search.json<{ items: { billNo: string }[] }>().items.map((b) => b.billNo)).toEqual([
      'VP-C-2627-000004',
    ]);
    expect((await h.call('GET', '/bills?cursor=nonsense', { device, sid })).statusCode).toBe(400);
  });

  it('detail and reprint (audited, DUPLICATE)', async () => {
    await sell(saleBody(fx));
    const detail = await h.call('GET', '/bills/VP-C-2627-000001', { device, sid });
    expect(detail.statusCode).toBe(200);
    expect(
      (await h.call('GET', '/bills/VP-C-2627-000099', { device, sid })).json<ErrorBody>().error,
    ).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Bill not found',
    });

    const key = '3f6c1d2e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
    const reprint = await h.call('POST', '/bills/VP-C-2627-000001/reprints', {
      device,
      sid,
      body: {},
      headers: { 'idempotency-key': key },
    });
    expect(reprint.statusCode).toBe(201);
    expect(reprint.json()).toMatchObject({ duplicate: true, bill: { billNo: 'VP-C-2627-000001' } });
    const audit = await h.admin
      .selectFrom('platform.audit_log')
      .selectAll()
      .where('action', '=', 'bill.reprint')
      .execute();
    expect(audit).toHaveLength(1);
    const missingKey = await h.call('POST', '/bills/VP-C-2627-000001/reprints', {
      device,
      sid,
      body: {},
    });
    expect(missingKey.statusCode).toBe(400);
  });

  it('set customer refuses a bill that already has a mobile', async () => {
    await sell(saleBody(fx));
    const res = await h.call('POST', '/bills/VP-C-2627-000001/customer', {
      device,
      sid,
      body: { mobile: '9123456789' },
      headers: { 'idempotency-key': '1f6c1d2e-4b5a-4c7d-8e9f-0a1b2c3d4e5f' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json<ErrorBody>().error).toMatchObject({
      code: 'BILL_HAS_CUSTOMER',
      message: 'This bill already has a customer number.',
    });
  });
});
