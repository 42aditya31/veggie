import { SseEnvelope } from '@vp/api-core';
import { connectListener } from '@vp/database';
import { OutboxListener } from '@vp/server-core';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '@/app';
import type { AdminEventHub } from '@/plugins/sse';

import { createTestContainer } from '../../../test/helpers/build-test-app';
import { createAdminUser } from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, TEST_DATABASE_URL, type TestDb } from '../../../test/helpers/test-db';

const STREAM = '/api/admin/v1/events/stream';

let tdb: TestDb;
let app: FastifyInstance;
let hub: AdminEventHub;
let cookie: string;

beforeEach(async () => {
  tdb = await openTestDb();
  const container = createTestContainer({
    db: tdb.db,
    clock: fixedClock('2026-12-02T06:00:00.000Z'),
  });
  hub = container.events.hub;
  app = await buildApp(container);
  const owner = await createAdminUser(tdb.db, { role: 'owner' });
  cookie = await loginCookie(app, owner.mobile);
  // A clean outbox inside the test transaction; the rollback brings the rows back.
  await tdb.db.deleteFrom('platform.app_events').execute();
  // One stored event, as in a running shop: in an empty table every number below the next one
  // looks like a gap, which the hub waits out once (2 s, review F-03).
  await insertEvent('expense.changed');
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

/** Opens a stream; the response arrives once the hub ends it. */
const stream = (headers: Record<string, string> = {}, url = STREAM) =>
  app.inject({ method: 'GET', url, headers: { cookie, ...headers } });
const streamsOpen = (count: number) =>
  vi.waitFor(() => {
    expect(hub.size).toBe(count);
  });
const insertEvent = (type: string, payload: object = {}) =>
  tdb.db
    .insertInto('platform.app_events')
    .values({
      type,
      source_app: type === 'session.ended' ? 'pos' : 'admin',
      entity_type: 'expense',
      entity_id: 'EXP-0039',
      payload: JSON.stringify(payload),
    })
    .returning('seq')
    .executeTakeFirstOrThrow();
/** The `id` / `event` / `data` messages of a stream body (13 §7). */
const messages = (body: string) =>
  body.split('\n\n').flatMap((block) => {
    const id = /^id: (\d+)$/m.exec(block)?.[1];
    const event = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    return id !== undefined && event !== undefined && data !== undefined
      ? [{ id: Number(id), event, data: SseEnvelope.parse(JSON.parse(data)) }]
      : [];
  });

describe('GET /events/stream (04 #91, §B.9)', () => {
  it('sends new events as SSE messages, with pings, on an uncached stream', async () => {
    const response = stream();
    await streamsOpen(1);

    const { seq } = await insertEvent('expense.changed', {
      expenseCode: 'EXP-0039',
      change: 'paid',
    });
    await hub.pump();
    hub.heartbeat();
    hub.closeAll();
    const res = await response;

    expect(res.statusCode).toBe(200);
    expect(res.headers).toMatchObject({
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    });
    expect(messages(res.body)).toMatchObject([
      {
        id: seq,
        event: 'expense.changed',
        data: {
          seq,
          type: 'expense.changed',
          entity: { type: 'expense', id: 'EXP-0039' },
          payload: { expenseCode: 'EXP-0039', change: 'paid' },
        },
      },
    ]);
    expect(res.body).toContain(': ping\n\n');
  });

  it('replays what came after Last-Event-ID, without POS-private events', async () => {
    const first = await insertEvent('expense.changed');
    await insertEvent('session.ended');
    const third = await insertEvent('staff.changed', { change: 'payment' });

    const byHeader = stream({ 'last-event-id': String(first.seq) });
    await streamsOpen(1);
    const byQuery = stream({}, `${STREAM}?lastEventId=${String(first.seq)}`);
    await streamsOpen(2);
    await hub.pump();
    hub.closeAll();

    for (const res of [await byHeader, await byQuery]) {
      expect(messages(res.body).map((m) => [m.id, m.event])).toEqual([
        [third.seq, 'staff.changed'],
      ]);
    }
  });

  it('asks for a resync when the replay is no longer possible', async () => {
    const only = await insertEvent('expense.changed');

    const response = stream({ 'last-event-id': String(only.seq - 5) });
    await streamsOpen(1);
    await hub.pump();
    hub.closeAll();

    expect(messages((await response).body)).toMatchObject([
      { id: only.seq, event: 'resync.required', data: { type: 'resync.required', payload: {} } },
    ]);
  });

  it('closes the stream once its session has ended', async () => {
    const response = stream();
    await streamsOpen(1);

    await app.inject({
      method: 'POST',
      url: '/api/admin/v1/auth/logout',
      headers: { ...CLIENT_HEADERS, cookie },
    });
    await hub.revalidate();

    expect((await response).statusCode).toBe(200);
    expect(hub.size).toBe(0);
  });

  it('keeps five streams per user, closing the oldest', async () => {
    const oldest = stream();
    await streamsOpen(1);
    const others: ReturnType<typeof stream>[] = [];
    for (let open = 2; open <= 5; open += 1) {
      others.push(stream());
      await streamsOpen(open);
    }

    others.push(stream());
    await oldest;

    expect(hub.size).toBe(5);
    hub.closeAll();
    await Promise.all(others);
  });

  it('lets the server stop while a browser has the stream open (04 §G)', async () => {
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const response = await fetch(`${address}${STREAM}`, { headers: { cookie } });
    await streamsOpen(1);

    await app.close(); // a stream left open would keep it waiting until the test times out

    expect(response.status).toBe(200);
    await response.text(); // the stream has ended
    expect(hub.size).toBe(0);
  });

  it('needs a session', async () => {
    const res = await app.inject({ method: 'GET', url: STREAM });

    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  });
});

describe('OutboxListener on the real database (04 §B.9)', () => {
  it('is woken by NOTIFY vp_events', async () => {
    const onNotify = vi.fn();
    const onError = vi.fn();
    const listener = new OutboxListener({
      connect: () =>
        connectListener({
          connectionString: TEST_DATABASE_URL,
          applicationName: 'vp-admin-api-test-listen',
        }),
      channel: 'vp_events',
      onNotify,
      onError,
      retryMs: 1_000,
    });
    await listener.start();
    const sender = await connectListener({
      connectionString: TEST_DATABASE_URL,
      applicationName: 'vp-admin-api-test',
    });
    try {
      await sender.query("select pg_notify('vp_events', '0')");
      // Once on connecting (to catch up), then for the NOTIFY.
      await vi.waitFor(() => {
        expect(onNotify.mock.calls.length).toBeGreaterThanOrEqual(2);
      });
      expect(onError).not.toHaveBeenCalled();
    } finally {
      await sender.end();
      await listener.stop();
    }
  });
});
