import { createHash } from 'node:crypto';

import { createDb, type Database } from '@vp/database';
import { createLogger } from '@vp/server-core';
import { sql } from 'kysely';

import { buildApp } from '@/app';
import { createContainer } from '@/container';
import type { PinVerifier } from '@/modules/session/pin-verifier';

import { testEnv } from './build-test-app';
import { posAppUrl, superuserUrl } from './scratch-db';

/** 11:30 IST on Friday 4 December 2026: business date 2026-12-04, FY 2627. */
export const T0 = new Date('2026-12-04T06:00:00.000Z');

/** A clock the test moves by hand. */
export function testClock(start = T0) {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    set: (at: Date) => {
      current = at.getTime();
    },
    advance: (ms: number) => {
      current += ms;
    },
  };
}

/** Fake hashes `test-pin:1111`: Argon2 is slow, and its own test covers the real verifier. */
export const fakePinHash = (pin: string) => `test-pin:${pin}`;
export const fakePinVerifier: PinVerifier = {
  verify: (hash, pin) => Promise.resolve(hash === fakePinHash(pin)),
};

export const PAIRING_CODES = { 'POS-01': 'K7QM3XTP', 'POS-02': 'H4WN8RZA' } as const;
export const CASHIERS = {
  ramesh: { code: 'CSH-001', name: 'Ramesh Yadav', short: 'Ramesh', role: 'cashier', pin: '1111' },
  pooja: { code: 'CSH-002', name: 'Pooja Shah', short: 'Pooja', role: 'cashier', pin: '2222' },
  sunita: { code: 'CSH-003', name: 'Sunita Rao', short: 'Sunita', role: 'manager', pin: '3333' },
} as const;
export const OWNER_PIN = '9999';

export interface Fixtures {
  terminals: Record<'POS-01' | 'POS-02', number>;
  cashiers: Record<keyof typeof CASHIERS, number>;
  products: { tomato: number; onion: number; banana: number; coriander: number };
}

/**
 * Empties everything the tests write and loads a known shop (superuser on the scratch database):
 * two counters, three cashiers (Sunita is a Manager), four products and their price history.
 */
export async function loadFixtures(admin: Database): Promise<Fixtures> {
  await sql`
    truncate sales.credit_notes, sales.bill_edit_lines, sales.bill_edits, sales.bill_payments,
             sales.bill_lines, sales.bills, sales.pin_failures, sales.terminal_sessions,
             sales.idempotency_keys, staff.terminal_pairing_codes, sales.terminal_devices,
             inventory.stock_movements, catalog.price_history, platform.app_events,
             platform.audit_log, customers.customers
      restart identity cascade`.execute(admin);
  await sql`delete from staff.terminals`.execute(admin);
  await sql`delete from staff.cashiers`.execute(admin);
  await sql`delete from inventory.stock_levels`.execute(admin);
  await sql`delete from catalog.products`.execute(admin);
  await sql`update platform.number_series set next_value = 1 where owner_app = 'pos'`.execute(
    admin,
  );
  await sql`update platform.store_settings
               set owner_approval_pin_hash = ${fakePinHash(OWNER_PIN)}, owner_approver_name = 'Anil Shah',
                   edit_limit_paise = 50000, shop_phone = '98200 00000',
                   shop_address = 'Shop 4, Market Road' || chr(10) || 'Pune', upi_id = 'veggiepoint@okaxis'`.execute(
    admin,
  );

  const owner =
    (await admin
      .selectFrom('platform.admin_users')
      .select('id')
      .where('role', '=', 'owner')
      .executeTakeFirst()) ??
    (await admin
      .insertInto('platform.admin_users')
      .values({ name: 'Anil Shah', mobile: '9876543210', role: 'owner', pin_hash: 'x' })
      .returning('id')
      .executeTakeFirstOrThrow());

  const cashier = async (c: (typeof CASHIERS)[keyof typeof CASHIERS]) =>
    (
      await admin
        .insertInto('staff.cashiers')
        .values({
          code: c.code,
          name: c.name,
          short_name: c.short,
          role: c.role,
          pin_hash: fakePinHash(c.pin),
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  const cashiers = {
    ramesh: await cashier(CASHIERS.ramesh),
    pooja: await cashier(CASHIERS.pooja),
    sunita: await cashier(CASHIERS.sunita),
  };

  const terminals = { 'POS-01': 0, 'POS-02': 0 };
  for (const [code, name, location, width] of [
    ['POS-01', 'Counter 1', 'Main counter · entrance', 80],
    ['POS-02', 'Counter 2', 'Fruits & dairy side', 58],
  ] as const) {
    const row = await admin
      .insertInto('staff.terminals')
      .values({ code, name, location, printer_width_mm: width })
      .returning('id')
      .executeTakeFirstOrThrow();
    terminals[code] = row.id;
    await admin
      .insertInto('staff.terminal_pairing_codes')
      .values({
        terminal_id: row.id,
        code_hash: createHash('sha256').update(PAIRING_CODES[code]).digest(),
        expires_at: new Date(T0.getTime() + 15 * 60_000),
        created_by_user_id: owner.id,
      })
      .execute();
  }

  const category = await admin
    .selectFrom('catalog.categories')
    .select('id')
    .orderBy('sort_order')
    .executeTakeFirstOrThrow();
  const product = async (
    name: string,
    nameHi: string,
    unit: string,
    pricePaise: number,
    trackStock: boolean,
    available: boolean,
    onHandMilli: number,
  ) => {
    const row = await admin
      .insertInto('catalog.products')
      .values({
        name,
        name_hi: nameHi,
        category_id: category.id,
        unit,
        price_paise: pricePaise,
        cost_paise: Math.floor(pricePaise / 2),
        margin_pct: 100,
        track_stock: trackStock,
        available,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await admin
      .updateTable('inventory.stock_levels')
      .set({ on_hand_milli: onHandMilli })
      .where('product_id', '=', row.id)
      .execute();
    await admin
      .insertInto('catalog.price_history')
      .values({
        product_id: row.id,
        price_paise: pricePaise,
        cost_paise: Math.floor(pricePaise / 2),
        margin_pct: 100,
        business_date: '2026-11-01',
        source: 'daily_cost',
        created_at: new Date('2026-11-01T03:00:00.000Z'),
      })
      .execute();
    return row.id;
  };
  const products = {
    tomato: await product('Tomato', 'Tamatar', 'kg', 4000, true, true, 18_500),
    onion: await product('Onion', 'Pyaaz', 'kg', 3000, true, true, 1_000),
    banana: await product('Banana', 'Kela', 'dozen', 6000, false, true, 0),
    coriander: await product('Coriander', '', 'bunch', 1000, false, false, 0),
  };
  return { terminals, cashiers, products };
}

export interface Caller {
  device?: string;
  sid?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /** The caller's address (rate limits count per address before pairing). */
  ip?: string;
}

/** The app on the scratch database as vp_pos_app, with a test clock and fake PINs. */
export async function openHarness(
  options: { realPins?: PinVerifier; logger?: ReturnType<typeof createLogger> } = {},
) {
  const db = createDb({ connectionString: posAppUrl(), applicationName: 'vp-pos-api-test' });
  const admin = createDb({
    connectionString: superuserUrl(),
    applicationName: 'vp-pos-api-test-admin',
  });
  const clock = testClock();
  const container = createContainer(testEnv(), {
    db,
    clock,
    logger: options.logger ?? createLogger({ name: 'pos-api', level: 'silent' }),
    pinVerifier: options.realPins ?? fakePinVerifier,
    listen: false,
  });
  const app = await buildApp(container);
  await app.ready();

  async function call(method: 'GET' | 'POST' | 'DELETE', url: string, c: Caller = {}) {
    const cookies = [
      ...(c.device ? [`vp_pos_device=${c.device}`] : []),
      ...(c.sid ? [`vp_pos_sid=${c.sid}`] : []),
    ];
    return app.inject({
      method,
      url: `/api/pos/v1${url}`,
      remoteAddress: c.ip ?? '127.0.0.1',
      headers: {
        ...(method === 'GET' ? {} : { 'x-vp-client': 'pos-web@1.0.0' }),
        ...(cookies.length > 0 ? { cookie: cookies.join('; ') } : {}),
        ...(c.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...c.headers,
      },
      ...(c.body === undefined ? {} : { payload: JSON.stringify(c.body) }),
    });
  }

  let pairings = 0;
  const cookieOf = (res: { cookies: { name: string; value: string }[] }, name: string) =>
    res.cookies.find((k) => k.name === name)?.value;

  return {
    app,
    db,
    admin,
    clock,
    container,
    call,
    cookieOf,
    async reset(): Promise<Fixtures> {
      clock.set(T0);
      return loadFixtures(admin);
    },
    /** Pairs a browser with a counter; returns its device cookie. */
    async pair(terminal: 'POS-01' | 'POS-02'): Promise<string> {
      pairings += 1;
      const res = await call('POST', '/device/pairing', {
        body: { pairingCode: PAIRING_CODES[terminal] },
        ip: `10.0.${String(Math.floor(pairings / 250))}.${String(pairings % 250)}`,
      });
      const device = cookieOf(res, 'vp_pos_device');
      if (res.statusCode !== 201 || device === undefined)
        throw new Error(`pairing failed: ${res.body}`);
      return device;
    },
    /** Signs a cashier in on the device's counter; returns the session cookie. */
    async signIn(
      device: string,
      terminal: string,
      cashier: keyof typeof CASHIERS,
    ): Promise<string> {
      const c = CASHIERS[cashier];
      const res = await call('POST', '/session', {
        device,
        body: { terminalCode: terminal, cashierCode: c.code, pin: c.pin },
      });
      const sid = cookieOf(res, 'vp_pos_sid');
      if (res.statusCode !== 201 || sid === undefined)
        throw new Error(`sign-in failed: ${res.body}`);
      return sid;
    },
    /** A paired POS-01 with Ramesh signed in. */
    async counter(
      terminal: 'POS-01' | 'POS-02' = 'POS-01',
      cashier: keyof typeof CASHIERS = 'ramesh',
    ) {
      const device = await this.pair(terminal);
      const sid = await this.signIn(device, terminal, cashier);
      return { device, sid };
    },
    /** Rows of the outbox, oldest first. */
    events: (type?: string) => {
      let q = admin.selectFrom('platform.app_events').selectAll().orderBy('seq');
      if (type) q = q.where('type', '=', type);
      return q.execute();
    },
    async close(): Promise<void> {
      await app.close();
      await db.destroy();
      await admin.destroy();
    },
  };
}

export type Harness = Awaited<ReturnType<typeof openHarness>>;

/** A promise the test settles by hand (the executor runs at once, so `settle` is always set). */
export function deferred() {
  let settle: ((value: undefined) => void) | undefined;
  const promise = new Promise<undefined>((resolve) => {
    settle = resolve;
  });
  return { promise, resolve: () => settle?.(undefined) };
}

/** A valid sale body for POS-01: 1.25 kg tomato at ₹40/kg (₹50), cash ₹100. */
export function saleBody(fx: Fixtures, overrides: Record<string, unknown> = {}) {
  return {
    txn: `POS-01-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`,
    lines: [
      { productId: fx.products.tomato, qtyMilli: 1250, unitPricePaise: 4000, entryMode: 'scale' },
    ],
    payment: { mode: 'cash', cashTenderedPaise: 10_000 },
    expectedTotalPaise: 5000,
    customer: { mobile: '9833344556' },
    delivery: 'print',
    ...overrides,
  };
}
