import { ActivityResponse } from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import { createAdminUser, createTerminal } from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

const BASE = '/api/admin/v1';

let tdb: TestDb;
let app: FastifyInstance;
let cookie: string;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-02T06:00:00.000Z') });
  const owner = await createAdminUser(tdb.db, { role: 'owner' });
  cookie = await loginCookie(app, owner.mobile);
  // A clean feed inside the test transaction; the rollback brings the rows back.
  await tdb.db.deleteFrom('platform.app_events').execute();
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

/** An outbox row as a backend writes it; `activity: null` is an event with no feed line. */
const event = (
  input: {
    activity?: string | null;
    text?: string;
    type?: string;
    terminalId?: number;
  } = {},
) =>
  tdb.db
    .insertInto('platform.app_events')
    .values({
      type: input.type ?? 'expense.changed',
      source_app: input.terminalId === undefined ? 'admin' : 'pos',
      entity_type: 'expense',
      entity_id: 'EXP-0039',
      actor_type: input.terminalId === undefined ? 'admin_user' : 'cashier',
      terminal_id: input.terminalId ?? null,
      activity_type: input.activity === undefined ? 'expense' : input.activity,
      text: input.text ?? 'Expense ₹9,800 · Mandi & suppliers',
      payload: JSON.stringify({}),
    })
    .returning('seq')
    .executeTakeFirstOrThrow();
const feed = async (query = '') =>
  ActivityResponse.parse(
    (
      await app.inject({ method: 'GET', url: `${BASE}/activity${query}`, headers: { cookie } })
    ).json(),
  );

describe('GET /activity (04 #90)', () => {
  it('lists feed lines newest first, naming the counter of POS events', async () => {
    const terminal = await createTerminal(tdb.db);
    const expense = await event();
    await event({ activity: null, type: 'settings.updated' });
    const bill = await event({
      type: 'bill.completed',
      activity: 'sale',
      text: 'Bill ₹250 · Ramesh',
      terminalId: terminal.id,
    });

    const body = await feed();

    // `at` is the database's own time; ActivityResponse has already checked its format.
    expect(body.items).toMatchObject([
      {
        seq: bill.seq,
        activityType: 'sale',
        text: 'Bill ₹250 · Ramesh',
        entity: { type: 'expense', id: 'EXP-0039' },
        terminalCode: terminal.code,
      },
      {
        seq: expense.seq,
        activityType: 'expense',
        text: 'Expense ₹9,800 · Mandi & suppliers',
        terminalCode: null,
      },
    ]);
    expect(body.nextCursor).toBeNull();
  });

  it('filters by type and pages with a cursor, 12 at a time by default', async () => {
    const sales: number[] = [];
    for (let i = 0; i < 3; i += 1) sales.push((await event({ activity: 'sale' })).seq);
    await event({ activity: 'staff' });
    const pos = await event({ activity: 'pos' });

    const first = await feed('?types=sale,pos&limit=2');
    expect(first.items.map((i) => i.seq)).toEqual([pos.seq, sales[2]]);
    const second = await feed(`?types=sale,pos&limit=2&cursor=${first.nextCursor ?? ''}`);
    expect(second.items.map((i) => i.seq)).toEqual([sales[1], sales[0]]);
    expect(second.nextCursor).toBeNull();
    expect((await feed()).items).toHaveLength(5);

    const bad = await app.inject({
      method: 'GET',
      url: `${BASE}/activity?types=sale,gossip`,
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('is open to every signed-in user and to no one else', async () => {
    await event();
    const manager = await createAdminUser(tdb.db);
    const managerCookie = await loginCookie(app, manager.mobile);

    const asManager = await app.inject({
      method: 'GET',
      url: `${BASE}/activity`,
      headers: { cookie: managerCookie },
    });
    expect(asManager.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `${BASE}/activity` })).statusCode).toBe(401);
  });
});
