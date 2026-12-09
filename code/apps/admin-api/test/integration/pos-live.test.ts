// Counters and cashiers with real POS activity (04 #68, #71, #74, #77): devices, open sessions,
// bills, an edit and a refund, written as the POS Backend role in a scratch database of their own
// (the test transaction of test-db.ts runs as vp_admin_app, which cannot write `sales`).
import { randomBytes } from 'node:crypto';

import { CashiersResponse, TerminalRow, TerminalsResponse } from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp } from '../helpers/build-test-app';
import { createAdminUser, createCashier, createTerminal } from '../helpers/factories';
import { fixedClock } from '../helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../helpers/login';
import { openScratchDb, type ScratchDb } from '../helpers/scratch-db';

const BASE = '/api/admin/v1';
/** The Admin clock's business date; the POS rows below are dated by it. */
const TODAY = '2026-12-02';

let scratch: ScratchDb;
let pos: pg.Client;
let app: FastifyInstance;
let cookie: string;
let shop: Awaited<ReturnType<typeof seed>>;

/** One device per counter, seen `secondsAgo` ago (`null`: never paired). */
async function pairDevice(terminalId: number, secondsAgo: number): Promise<number> {
  const { rows } = await pos.query<{ id: string }>(
    `insert into sales.terminal_devices
       (terminal_id, token_hash, device_epoch_at_pairing, user_agent, paired_at, last_seen_at)
     values ($1, $2, 0, 'test', now() - interval '1 day', now() - make_interval(secs => $3))
     returning id`,
    [terminalId, randomBytes(32), secondsAgo],
  );
  return Number(rows[0]?.id);
}

async function openSession(terminalId: number, cashierId: number, deviceId: number, since: string) {
  const { rows } = await pos.query<{ id: string }>(
    `insert into sales.terminal_sessions (terminal_id, cashier_id, device_id, token_hash,
       session_epoch_at_start, credential_version_at_start, started_at, last_seen_at)
     values ($1, $2, $3, $4, 0, 1, $5, now()) returning id`,
    [terminalId, cashierId, deviceId, randomBytes(32), since],
  );
  return Number(rows[0]?.id);
}

let billNo = 0;
async function bill(b: {
  terminalId: number;
  cashierId: number;
  sessionId: number;
  totalPaise: number;
  date?: string;
  status?: 'completed' | 'voided';
  createdAt: string;
}): Promise<number> {
  billNo += 1;
  await pos.query('begin');
  const { rows } = await pos.query<{ id: string }>(
    `insert into sales.bills (bill_no, txn, terminal_id, cashier_id, session_id, status,
       subtotal_paise, round_off_paise, total_paise, business_date, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, 0, $7, $8, $9) returning id`,
    [
      `VP-C-2627-${String(billNo).padStart(6, '0')}`,
      `txn-${String(billNo)}`,
      b.terminalId,
      b.cashierId,
      b.sessionId,
      b.status ?? 'completed',
      b.totalPaise,
      b.date ?? TODAY,
      b.createdAt,
    ],
  );
  const id = Number(rows[0]?.id);
  if (b.totalPaise > 0) {
    await pos.query(
      `insert into sales.bill_payments (bill_id, rev, direction, mode, amount_paise,
         business_date, created_at) values ($1, 1, 'sale', 'cash', $2, $3, $4)`,
      [id, b.totalPaise, b.date ?? TODAY, b.createdAt],
    );
  }
  await pos.query('commit');
  return id;
}

/** A reduce edit with a cash refund, made today on another counter (K7: refunds count there). */
async function refund(billId: number, terminalId: number, cashierId: number, fromPaise: number) {
  const deltaPaise = -4_000;
  await pos.query('begin');
  await pos.query(
    `insert into sales.bill_edits (bill_id, from_rev, to_rev, edited_by_cashier_id, terminal_id,
       reason, from_total_paise, to_total_paise, delta_paise, settlement_mode, idempotency_key,
       created_at)
     values ($1, 1, 2, $2, $3, 'Wrong quantity', $4, $5, $6, 'cash', 'edit-1',
       '2026-12-02T08:00:00Z')`,
    [billId, cashierId, terminalId, fromPaise, fromPaise + deltaPaise, deltaPaise],
  );
  await pos.query(
    `insert into sales.bill_payments (bill_id, rev, direction, mode, amount_paise, business_date,
       created_at) values ($1, 2, 'refund', 'cash', $2, $3, '2026-12-02T08:00:00Z')`,
    [billId, -deltaPaise, TODAY],
  );
  await pos.query(
    `update sales.bills set rev = 2, status = 'edited', total_paise = $2, subtotal_paise = $2,
       edited_at = '2026-12-02T08:00:00Z' where id = $1`,
    [billId, fromPaise + deltaPaise],
  );
  await pos.query('commit');
}

/**
 * Counter 1: Pooja billing (two bills today, one edited with a ₹40 refund; one bill yesterday).
 * Counter 2: Ravi billing, one voided bill. Counter 3: paired, offline. Counter 4: never paired.
 */
async function seed() {
  const db = scratch.db;
  const pooja = await createCashier(db, { pin: '1111', name: 'Pooja Sharma' });
  const ravi = await createCashier(db, { pin: '2222', name: 'Ravi Kumar' });
  const meena = await createCashier(db, { pin: '3333', name: 'Meena Patel' });
  const c1 = await createTerminal(db, { assignedCashierId: pooja.id });
  const c2 = await createTerminal(db, { assignedCashierId: ravi.id });
  const c3 = await createTerminal(db);
  const c4 = await createTerminal(db);

  const d1 = await pairDevice(c1.id, 5);
  const d2 = await pairDevice(c2.id, 10);
  await pairDevice(c3.id, 600);
  const s1 = await openSession(c1.id, pooja.id, d1, '2026-12-02T03:00:00Z');
  const s2 = await openSession(c2.id, ravi.id, d2, '2026-12-02T04:00:00Z');

  await bill({
    terminalId: c1.id,
    cashierId: pooja.id,
    sessionId: s1,
    totalPaise: 30_000,
    createdAt: '2026-12-02T05:00:00Z',
  });
  const edited = await bill({
    terminalId: c1.id,
    cashierId: pooja.id,
    sessionId: s1,
    totalPaise: 10_050,
    createdAt: '2026-12-02T06:00:00Z',
  });
  await bill({
    terminalId: c1.id,
    cashierId: pooja.id,
    sessionId: s1,
    totalPaise: 99_900,
    date: '2026-12-01',
    createdAt: '2026-12-01T10:00:00Z',
  });
  await bill({
    terminalId: c2.id,
    cashierId: ravi.id,
    sessionId: s2,
    totalPaise: 0,
    status: 'voided',
    createdAt: '2026-12-02T05:30:00Z',
  });
  await refund(edited, c2.id, ravi.id, 10_050);

  return { pooja, ravi, meena, c1, c2, c3, c4 };
}

beforeAll(async () => {
  scratch = await openScratchDb();
  pos = await scratch.connectAsPos();
  app = await buildTestApp({ db: scratch.db, clock: fixedClock(`${TODAY}T09:00:00.000Z`) });
  cookie = await loginCookie(app, (await createAdminUser(scratch.db)).mobile);
  shop = await seed();
}, 60_000);

afterAll(async () => {
  await pos.end();
  await app.close();
  await scratch.drop();
});

const send = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>) =>
  app.inject({
    method,
    url: `${BASE}${url}`,
    headers: { ...CLIENT_HEADERS, cookie },
    ...(payload === undefined ? {} : { payload }),
  });

describe('GET /terminals with POS activity (04 #68)', () => {
  it('shows status, who is signed in and today’s bills per counter, and the KPI cards', async () => {
    const body = TerminalsResponse.parse((await send('GET', '/terminals')).json());
    const card = (code: string) => body.items.find((t) => t.code === code);

    expect(card(shop.c1.code)).toMatchObject({
      status: 'billing',
      isOnline: true,
      paired: true,
      signedIn: {
        cashierCode: shop.pooja.code,
        shortName: 'T1',
        since: '2026-12-02T03:00:00.000Z',
      },
      assignedCashier: { code: shop.pooja.code },
      billsToday: 2,
      salesTodayPaise: 36_050, // ₹300 + the edited bill's ₹60.50; yesterday's bill left out
      lastBillAt: '2026-12-02T06:00:00.000Z',
    });
    expect(card(shop.c2.code)).toMatchObject({
      status: 'billing',
      billsToday: 0,
      salesTodayPaise: 0,
    });
    expect(card(shop.c3.code)).toMatchObject({ status: 'offline', isOnline: false, paired: true });
    expect(card(shop.c4.code)).toMatchObject({
      status: 'offline',
      paired: false,
      deviceLastSeenAt: null,
    });
    expect(body.summary).toEqual({
      terminalsTotal: 4,
      onlineUnlocked: 2,
      billingNow: 2,
      counterSalesTodayPaise: 36_050,
      billsToday: 2,
      billEditsToday: 1,
      refundedTodayPaise: 4_000,
      nextTerminalCode: 'POS-01', // the factories set their own codes; the series is untouched
    });
  });
});

describe('GET /cashiers with POS activity (04 #77)', () => {
  it('counts each cashier’s bills today, and edits and refunds on them (AB-OQ-18)', async () => {
    const body = CashiersResponse.parse((await send('GET', '/cashiers')).json());
    const row = (code: string) => body.items.find((c) => c.code === code);

    expect(row(shop.pooja.code)).toMatchObject({
      counterNow: { terminalCode: shop.c1.code, terminalName: shop.c1.name },
      assignedTerminal: { code: shop.c1.code, name: shop.c1.name },
      // Ravi made the edit on Counter 2, but it was Pooja's bill.
      today: {
        bills: 2,
        salesPaise: 36_050,
        averageBillPaise: 18_025,
        edits: 1,
        refundedPaise: 4_000,
      },
    });
    expect(row(shop.ravi.code)).toMatchObject({
      counterNow: { terminalCode: shop.c2.code },
      today: { bills: 0, salesPaise: 0, averageBillPaise: null, edits: 0, refundedPaise: 0 },
    });
    expect(row(shop.meena.code)).toMatchObject({ counterNow: null, assignedTerminal: null });
    expect(body.summary).toMatchObject({ active: 3, onDuty: 2, disabled: 0 });
  });
});

describe('controls on counters in use (04 #71, #74)', () => {
  const epochs = () =>
    scratch.db
      .selectFrom('staff.terminals')
      .select(['code', 'session_epoch', 'assigned_cashier_id'])
      .where('code', 'in', [shop.c1.code, shop.c2.code])
      .orderBy('code')
      .execute();

  it('moving Pooja to Counter 2 ends her Counter 1 session; Ravi is signed out there by the POS', async () => {
    const res = await send('PUT', `/terminals/${shop.c2.code}/assigned-cashier`, {
      cashierCode: shop.pooja.code,
    });

    expect(res.statusCode).toBe(200);
    expect(TerminalRow.parse(res.json()).assignedCashier?.code).toBe(shop.pooja.code);
    expect(await epochs()).toEqual([
      { code: shop.c1.code, session_epoch: 1, assigned_cashier_id: null },
      // Counter 2's epoch stays: the POS ends Ravi's session because he is no longer assigned.
      { code: shop.c2.code, session_epoch: 0, assigned_cashier_id: shop.pooja.id },
    ]);
    const events = await scratch.db
      .selectFrom('platform.app_events')
      .select(['entity_id', 'text', 'payload'])
      .where('type', '=', 'terminal.updated')
      .orderBy('seq')
      .execute();
    expect(events).toEqual([
      {
        entity_id: shop.c1.code,
        text: null,
        payload: {
          terminalCode: shop.c1.code,
          changes: ['assigned_cashier', 'session_epoch'],
          assignedCashierCode: null,
          locked: false,
        },
      },
      {
        entity_id: shop.c2.code,
        text: `${shop.c2.name} updated`,
        payload: {
          terminalCode: shop.c2.code,
          changes: ['assigned_cashier'],
          assignedCashierCode: shop.pooja.code,
          locked: false,
        },
      },
    ]);
  });

  it('signing out names the cashier whose session was open', async () => {
    const res = await send('POST', `/terminals/${shop.c2.code}/sign-out`);

    expect(res.statusCode).toBe(200);
    const last = await scratch.db
      .selectFrom('platform.app_events')
      .select(['text', 'payload'])
      .orderBy('seq', 'desc')
      .executeTakeFirstOrThrow();
    expect(last).toMatchObject({
      text: `T2 signed out of ${shop.c2.name} by admin`,
      payload: { changes: ['session_epoch'], assignedCashierCode: null },
    });
  });
});
