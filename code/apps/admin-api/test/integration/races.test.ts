// 04 §F.3 I6, I8, I11 and the other "two people save at the same moment" cases: real requests at
// the same time, on a pool, in a scratch database of their own (test/helpers/scratch-db.ts).
import { randomUUID } from 'node:crypto';

import {
  CountStockResponse,
  CreateCashierResponse,
  EnableCashierResponse,
  ReceiveUdhaarResponse,
  SavedExpense,
  TerminalRow,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { buildApp } from '@/app';
import { generateSetupKey } from '@/shared/setup-key';

import { buildTestApp, createTestContainer } from '../helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  createCustomer,
  createEmployee,
  createExpense,
  createProduct,
  currentPayMonth,
  expenseCategories,
  nextMobile,
  productCategories,
} from '../helpers/factories';
import { fixedClock } from '../helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../helpers/login';
import { openScratchDb, type ScratchDb } from '../helpers/scratch-db';

const BASE = '/api/admin/v1';
const OWNER_PIN = '482913';

let scratch: ScratchDb;
let app: FastifyInstance;
let cookie: string;
let owner: { id: number; mobile: string };
let today: string;
let cats: Awaited<ReturnType<typeof expenseCategories>>;
let categories: Awaited<ReturnType<typeof productCategories>>;

beforeAll(async () => {
  scratch = await openScratchDb();
  const { month } = await currentPayMonth(scratch.db);
  today = `${month.slice(0, 8)}17`;
  app = await buildTestApp({ db: scratch.db, clock: fixedClock(`${today}T06:00:00.000Z`) });
  const user = await createAdminUser(scratch.db, { role: 'owner', pin: OWNER_PIN });
  owner = user;
  cookie = await loginCookie(app, user.mobile, OWNER_PIN);
  cats = await expenseCategories(scratch.db);
  categories = await productCategories(scratch.db);
}, 60_000);

afterAll(async () => {
  await app.close();
  await scratch.drop();
});

const send = (
  method: 'POST' | 'PATCH',
  url: string,
  payload: object,
  headers: Record<string, string> = {},
) =>
  app.inject({
    method,
    url: `${BASE}${url}`,
    headers: { ...CLIENT_HEADERS, cookie, 'idempotency-key': randomUUID(), ...headers },
    payload,
  });
/** The same call `times` times, all sent before any answers. */
const atOnce = (times: number, call: () => Promise<LightMyRequestResponse>) =>
  Promise.all(Array.from({ length: times }, call));
const statuses = (responses: readonly LightMyRequestResponse[]) =>
  responses.map((r) => r.statusCode).sort((a, b) => a - b);
const codeOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error.code;
const refusals = (responses: readonly LightMyRequestResponse[]) =>
  responses.filter((r) => r.statusCode >= 400).map(codeOf);

const expense = (payee = `Payee ${randomUUID()}`) => ({
  payee,
  amountPaise: 12_300,
  date: today,
  status: 'paid',
  categoryId: cats.tea,
  mode: 'cash',
});

describe('live events of saves that finish out of order (review F-03)', () => {
  it('sends an event that commits after a later one, in order', async () => {
    const container = createTestContainer({
      db: scratch.db,
      clock: fixedClock(`${today}T06:00:00.000Z`),
    });
    const { hub } = container.events;
    const streamApp = await buildApp(container);
    const slow = await scratch.connect();
    const fast = await scratch.connect();
    try {
      const streamCookie = await loginCookie(streamApp, owner.mobile, OWNER_PIN);
      const response = streamApp.inject({
        url: '/api/admin/v1/events/stream',
        headers: { cookie: streamCookie },
      });
      await vi.waitFor(() => {
        expect(hub.size).toBe(1);
      });
      const insert = `insert into platform.app_events (type, source_app, entity_type, entity_id)
        values ('expense.changed', 'admin', 'expense', $1) returning seq`;
      await slow.query('begin');
      const first = await slow.query<{ seq: number }>(insert, ['EXP-SLOW']);
      const second = await fast.query<{ seq: number }>(insert, ['EXP-FAST']);
      await hub.pump(); // only the later event is visible yet
      await slow.query('commit');
      await hub.pump();
      hub.closeAll();

      const ids = [...(await response).body.matchAll(/^id: (\d+)$/gm)].map((m) => Number(m[1]));
      expect(ids).toEqual([Number(first.rows[0]?.seq), Number(second.rows[0]?.seq)]);
    } finally {
      await slow.end();
      await fast.end();
      await streamApp.close();
    }
  });
});

describe('two people saving at the same moment (04 §F.3)', () => {
  it('I8: 20 expenses at once get 20 codes in a row', async () => {
    const responses = await atOnce(20, () => send('POST', '/expenses', expense()));

    expect(statuses(responses)).toEqual(Array.from({ length: 20 }, () => 201));
    const numbers = responses
      .map((r) => Number(SavedExpense.parse(r.json()).code.replace('EXP-', '')))
      .sort((a, b) => a - b);
    const first = numbers[0] ?? 0;
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => first + i));
  });

  it('I6: payments of one customer’s udhaar never take more than is owed', async () => {
    const customer = await createCustomer(scratch.db, { udhaarDuePaise: 100_000 });

    const responses = await atOnce(8, () =>
      send('POST', `/customers/${String(customer.id)}/udhaar-receipts`, { amountPaise: 30_000 }),
    );

    // ₹300 three times, the last ₹100, then nothing is owed.
    expect(statuses(responses)).toEqual([201, 201, 201, 201, 422, 422, 422, 422]);
    expect(new Set(refusals(responses))).toEqual(new Set(['UDHAAR_AMOUNT_INVALID']));
    const receipts = responses
      .filter((r) => r.statusCode === 201)
      .map((r) => ReceiveUdhaarResponse.parse(r.json()).receipt);
    expect(receipts.map((r) => r.amountPaise).sort((a, b) => a - b)).toEqual([
      10_000, 30_000, 30_000, 30_000,
    ]);
    const numbers = receipts.map((r) => Number(r.code.slice(-6))).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4]); // the refused ones used no number
    const after = await scratch.db
      .selectFrom('customers.customers')
      .select('udhaar_due_paise')
      .where('id', '=', customer.id)
      .executeTakeFirstOrThrow();
    expect(after.udhaar_due_paise).toBe(0);
  });

  it('I2: one request sent five times at once is saved once', async () => {
    const key = randomUUID();
    const body = expense();

    const responses = await atOnce(5, () =>
      send('POST', '/expenses', body, { 'idempotency-key': key }),
    );

    const saved = await scratch.db
      .selectFrom('finance.expenses')
      .select('code')
      .where('payee', '=', body.payee)
      .execute();
    expect(saved).toHaveLength(1);
    for (const res of responses) {
      // The same answer again, or "still being saved" when the first takes too long.
      if (res.statusCode === 201) expect(SavedExpense.parse(res.json()).code).toBe(saved[0]?.code);
      else expect(codeOf(res)).toBe('IDEMPOTENCY_KEY_REUSED');
    }
    expect(responses.filter((r) => r.headers['idempotent-replayed'] === undefined)).not.toEqual([]);
  });

  it('I11: a count waits for a sale in progress and corrects from what is left', async () => {
    const product = await createProduct(scratch.db, {
      categoryId: categories.vegetables,
      onHandMilli: 10_000,
    });
    const counter = await scratch.connect();
    let waiting: Promise<LightMyRequestResponse>;
    try {
      await counter.query('begin');
      await counter.query(
        'update inventory.stock_levels set on_hand_milli = on_hand_milli - 500 where product_id = $1',
        [product.id],
      );
      waiting = send('POST', '/stock/counts', { productId: product.id, countedMilli: 9_200 });
      await vi.waitFor(async () => {
        const blocked = await counter.query<{ n: number }>(
          `select count(*)::int as n from pg_stat_activity
           where application_name = 'vp-admin-api-race' and wait_event_type = 'Lock'`,
        );
        expect(blocked.rows[0]?.n).toBe(1);
      });
      await counter.query('commit');
    } finally {
      await counter.end();
    }

    const counted = CountStockResponse.parse((await waiting).json());
    expect(counted).toMatchObject({
      previousMilli: 9_500, // after the sale, not 10 000
      countedMilli: 9_200,
      deltaMilli: -300,
      product: { onHandMilli: 9_200 },
    });
  });

  it('stock received at once is added up, not overwritten', async () => {
    const product = await createProduct(scratch.db, {
      categoryId: categories.vegetables,
      onHandMilli: 1_000,
    });

    const responses = await atOnce(10, () =>
      send('POST', '/stock/receipts', { productId: product.id, qtyMilli: 500 }),
    );

    expect(statuses(responses)).toEqual(Array.from({ length: 10 }, () => 201));
    const level = await scratch.db
      .selectFrom('inventory.stock_levels')
      .select('on_hand_milli')
      .where('product_id', '=', product.id)
      .executeTakeFirstOrThrow();
    expect(level.on_hand_milli).toBe(6_000);
  });

  it('a salary paid twice at once is paid once', async () => {
    const employee = await createEmployee(scratch.db, { salaryPaise: 2_000_000 });

    const responses = await atOnce(2, () =>
      send('POST', `/employees/${employee.code}/payments`, {
        kind: 'salary',
        amountPaise: 2_000_000,
        mode: 'cash',
      }),
    );

    expect(statuses(responses)).toEqual([201, 422]);
    expect(refusals(responses)).toEqual(['SALARY_ALREADY_PAID']);
  });

  it('a bill marked paid twice at once is paid once', async () => {
    const bill = await createExpense(scratch.db, {
      categoryId: cats.rent,
      enteredByUserId: owner.id,
      date: today,
      status: 'unpaid',
    });

    const responses = await atOnce(2, () =>
      send(
        'POST',
        `/expenses/${bill.code}/mark-paid`,
        { paidOn: today, mode: 'upi' },
        { 'if-match': `"${String(bill.updated_at.getTime())}"` },
      ),
    );

    const [first, second] = statuses(responses);
    expect(first).toBe(200);
    expect([409, 412]).toContain(second); // already paid, or changed meanwhile
  });

  it('the next pay month opened twice at once opens once', async () => {
    const { month } = await currentPayMonth(scratch.db);
    const next = new Date(`${month}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const nextMonth = next.toISOString().slice(0, 10);
    const later = await buildTestApp({
      db: scratch.db,
      clock: fixedClock(`${nextMonth}T06:00:00.000Z`),
    });
    const laterCookie = await loginCookie(later, owner.mobile, OWNER_PIN);
    const responses = await atOnce(2, () =>
      later.inject({
        method: 'POST',
        url: `${BASE}/pay-periods`,
        headers: { ...CLIENT_HEADERS, cookie: laterCookie },
        payload: { month: nextMonth },
      }),
    );
    await later.close();

    expect(statuses(responses)).toEqual([201, 409]);
    expect(refusals(responses)).toEqual(['PAY_PERIOD_EXISTS']);
  });

  it('two Managers with one mobile number at once: one login is made', async () => {
    const mobile = nextMobile();

    const responses = await atOnce(2, () =>
      send('POST', '/admin-users', { name: 'Sunita Rao', mobile }),
    );

    expect(statuses(responses)).toEqual([201, 409]);
    expect(refusals(responses)).toEqual(['DUPLICATE_ADMIN_MOBILE']);
  });

  it('two logins for one employee at once: one is made', async () => {
    const employee = await createEmployee(scratch.db);

    const responses = await atOnce(2, () =>
      send('POST', '/admin-users', {
        name: employee.name,
        mobile: nextMobile(),
        employeeCode: employee.code,
      }),
    );

    expect(statuses(responses)).toEqual([201, 409]);
    expect(refusals(responses)).toEqual(['EMPLOYEE_ALREADY_HAS_LOGIN']);
  });

  it('two employees with one mobile number, or one POS name, at once: one is added', async () => {
    const employee = (name: string, mobile: string, createPosLogin: boolean) => ({
      name,
      mobile,
      monthlySalaryPaise: 1_500_000,
      joinedOn: today,
      designation: 'cashier',
      createPosLogin,
    });
    const mobile = nextMobile();

    const sameMobile = await atOnce(2, () =>
      send('POST', '/employees', employee('Ramesh Kumar', mobile, false)),
    );
    const sameName = await atOnce(2, () =>
      send('POST', '/employees', employee('Pooja Patil', nextMobile(), true)),
    );

    expect(statuses(sameMobile)).toEqual([201, 409]);
    expect(refusals(sameMobile)).toEqual(['DUPLICATE_EMPLOYEE_MOBILE']);
    expect(statuses(sameName)).toEqual([201, 409]);
    expect(refusals(sameName)).toEqual(['DUPLICATE_CASHIER_NAME']);
  });

  it('two cashiers with one PIN at once: one is made (04 #78, lock 7101)', async () => {
    const responses = await atOnce(2, () =>
      send('POST', '/cashiers', { name: `Cashier ${randomUUID()}`, pin: '6474', role: 'cashier' }),
    );

    expect(statuses(responses)).toEqual([201, 409]);
    expect(refusals(responses)).toEqual(['DUPLICATE_CASHIER_PIN']);
  });

  it('two cashiers enabled at once get different new PINs (04 #79, lock 7101)', async () => {
    const a = await createCashier(scratch.db, { pin: '4401', active: false });
    const b = await createCashier(scratch.db, { pin: '4402', active: false });

    const responses = await Promise.all(
      [a, b].map((cashier) => send('POST', `/cashiers/${cashier.code}/enable`, {})),
    );

    expect(statuses(responses)).toEqual([200, 200]);
    const pins = responses.map((r) => EnableCashierResponse.parse(r.json()).pin);
    expect(pins.every((pin) => pin !== undefined)).toBe(true);
    expect(new Set(pins).size).toBe(2);
  });

  it('one cashier enabled and disabled at once ends in one of the two states (04 #79, #80)', async () => {
    const cashier = await createCashier(scratch.db, { pin: '4403', active: false });

    const responses = await Promise.all([
      send('POST', `/cashiers/${cashier.code}/enable`, {}),
      send('POST', `/cashiers/${cashier.code}/disable`, {}),
    ]);

    expect(statuses(responses)).toEqual([200, 200]);
    const row = await scratch.db
      .selectFrom('staff.cashiers')
      .select('active')
      .where('id', '=', cashier.id)
      .executeTakeFirstOrThrow();
    const last = await scratch.db
      .selectFrom('platform.app_events')
      .select('payload')
      .where('type', '=', 'cashier.updated')
      .where('entity_id', '=', cashier.code)
      .orderBy('seq', 'desc')
      .executeTakeFirstOrThrow();
    // The last event says what the row says: the two writes did not interleave.
    expect(last.payload).toMatchObject({ change: row.active ? 'enabled' : 'disabled' });
  });

  it('a day approved twice at once is closed once (04 #37)', async () => {
    const counts = {
      '500': 4,
      '200': 0,
      '100': 0,
      '50': 0,
      '20': 0,
      '10': 0,
      '5': 0,
      '2': 0,
      '1': 0,
    };
    const responses = await atOnce(2, () =>
      send('POST', '/day-closes', {
        businessDate: today,
        openingFloatPaise: 200_000,
        denominations: counts,
        differenceReason: 'other',
      }),
    );

    expect(statuses(responses)).toEqual([201, 409]);
    expect(refusals(responses)).toEqual(['DAY_ALREADY_CLOSED']);
  });

  it('two counters with one name at once: one is added (04 #69)', async () => {
    const responses = await atOnce(2, () => send('POST', '/terminals', { name: 'Counter Race' }));

    expect(statuses(responses)).toEqual([201, 409]);
    expect(refusals(responses)).toEqual(['DUPLICATE_TERMINAL_NAME']);
  });

  it('one cashier assigned to two counters at once ends up on one (04 #71, §D.5)', async () => {
    const made = await send('POST', '/cashiers', { name: 'Assign Race', role: 'cashier' });
    const cashierCode = CreateCashierResponse.parse(made.json()).cashier.code;
    const a = await send('POST', '/terminals', { name: 'Race A' });
    const b = await send('POST', '/terminals', { name: 'Race B' });
    const codes = [TerminalRow.parse(a.json()).code, TerminalRow.parse(b.json()).code];

    const responses = await Promise.all(
      codes.map((code) =>
        app.inject({
          method: 'PUT',
          url: `${BASE}/terminals/${code}/assigned-cashier`,
          headers: { ...CLIENT_HEADERS, cookie },
          payload: { cashierCode },
        }),
      ),
    );

    expect(statuses(responses)).toEqual([200, 200]);
    const assigned = await scratch.db
      .selectFrom('staff.terminals as t')
      .innerJoin('staff.cashiers as c', 'c.id', 't.assigned_cashier_id')
      .select('t.code')
      .where('c.code', '=', cashierCode)
      .execute();
    expect(assigned).toHaveLength(1);
  });

  it('costs and margins of the same products saved crosswise never block each other', async () => {
    const products = await Promise.all(
      [1, 2, 3].map(() => createProduct(scratch.db, { categoryId: categories.leafy })),
    );
    const ids = products.map((p) => p.id);
    const costs = (order: readonly number[], costPaise: number) =>
      send('POST', '/prices/daily-costs', {
        items: order.map((productId) => ({ productId, costPaise })),
      });
    const margins = (order: readonly number[], marginPct: number) =>
      send('POST', '/products/margin-updates', {
        items: order.map((productId) => ({ productId, marginPct })),
      });
    const back = [...ids].reverse();

    const responses = await Promise.all([
      costs(ids, 3_000),
      margins(back, 50),
      costs(back, 3_100),
      margins(ids, 55),
      costs(ids, 3_200),
      margins(back, 60),
    ]);

    expect(statuses(responses)).toEqual([200, 200, 200, 200, 200, 200]);
    const rows = await scratch.db
      .selectFrom('catalog.products')
      .select(['cost_paise', 'margin_pct', 'price_paise'])
      .where('id', 'in', ids)
      .execute();
    // Whoever came last, each product has one save's cost, one save's margin and their price.
    for (const row of rows) {
      expect([3_000, 3_100, 3_200]).toContain(row.cost_paise);
      expect([50, 55, 60]).toContain(row.margin_pct);
    }
    expect(new Set(rows.map((r) => JSON.stringify(r))).size).toBe(1);
  });
});

describe('owner PIN reset with the setup key at the same moment (spec 17 §2.4)', () => {
  // Last in the file on purpose: a reset ends every owner session, the cookie above included.
  it('one key sent three times at once resets the PIN once (lock 7102)', async () => {
    const { key, hash } = generateSetupKey();
    const recovery = createTestContainer({
      db: scratch.db,
      env: { OWNER_RECOVERY_KEY_HASH: hash },
    }).ownerRecovery;

    const results = await Promise.allSettled(
      ['111111', '222222', '333333'].map((pin, i) =>
        recovery.recover(
          { newPin: pin, confirmPin: pin, setupKey: key },
          { requestId: randomUUID(), ip: `10.0.0.${String(i + 1)}` },
        ),
      ),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const refused = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    expect(refused).toHaveLength(2);
    for (const error of refused) {
      expect(error).toMatchObject({ code: 'FORBIDDEN', details: { reason: 'key_used' } });
    }
  });
});
