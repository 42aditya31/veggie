import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  idempotencyCleanupJob,
  offlineSweeperJob,
  pinFailureCleanupJob,
  sessionSweepJob,
} from '@/jobs/pos-jobs';
import { createOutboxRepository } from '@/modules/outbox/outbox.repository';
import { createSessionEnder } from '@/modules/session/session-ender';

import {
  CASHIERS,
  type Fixtures,
  type Harness,
  openHarness,
  saleBody,
  deferred,
} from '../helpers/harness';

let h: Harness;
let fx: Fixtures;
const outbox = createOutboxRepository();

beforeAll(async () => {
  h = await openHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  fx = await h.reset();
});

const openSessions = () =>
  h.admin
    .selectFrom('sales.terminal_sessions')
    .select(['terminal_id', 'cashier_id', 'ended_reason'])
    .where('ended_at', 'is', null)
    .execute();

describe('offline sweeper (06 §B.9)', () => {
  it('marks a silent device once and raises one heartbeat_lost; never ends the session', async () => {
    await h.counter();
    const job = offlineSweeperJob({ clock: h.clock, outbox });
    expect(await job.run(h.db)).toBeNull();

    h.clock.advance(61_000);
    expect(await job.run(h.db)).toEqual({ devices: 1, terminals: 1 });
    const lost = await h.events('terminal.heartbeat_lost');
    expect(lost).toHaveLength(1);
    expect(lost[0]?.payload).toMatchObject({ terminalCode: 'POS-01' });
    expect(await openSessions()).toHaveLength(1);

    h.clock.advance(61_000);
    expect(await job.run(h.db)).toBeNull();
  });

  it('raises nothing while another device of the counter is still online', async () => {
    await h.pair('POS-01');
    h.clock.advance(61_000);
    // A second browser on the same counter, seen just now (a pairing code works only once).
    const terminal = await h.admin
      .selectFrom('staff.terminals')
      .select('device_epoch')
      .where('code', '=', 'POS-01')
      .executeTakeFirstOrThrow();
    await h.admin
      .insertInto('sales.terminal_devices')
      .values({
        terminal_id: fx.terminals['POS-01'],
        device_epoch_at_pairing: terminal.device_epoch,
        token_hash: Buffer.from('second-device'),
        user_agent: 'test',
        paired_at: h.clock.now(),
        last_seen_at: h.clock.now(),
      })
      .execute();
    expect(await offlineSweeperJob({ clock: h.clock, outbox }).run(h.db)).toEqual({
      devices: 1,
      terminals: 0,
    });
    expect(await h.events('terminal.heartbeat_lost')).toHaveLength(0);
  });
});

describe('session sweep (06 §B.12)', () => {
  it('ends a session Admin locked out, once', async () => {
    await h.counter();
    const job = sessionSweepJob({ clock: h.clock, outbox });
    expect(await job.run(h.db)).toBeNull();
    await h.admin
      .updateTable('staff.terminals')
      .set({ locked: true })
      .where('code', '=', 'POS-01')
      .execute();
    expect(await job.run(h.db)).toEqual({ ended: 1 });
    expect(await job.run(h.db)).toBeNull();
    const [ended] = await h.events('session.ended');
    expect(ended?.payload).toMatchObject({ terminalCode: 'POS-01', reason: 'terminal_locked' });
  });
});

describe('cleanup jobs', () => {
  it('drops idempotency keys older than 48 h', async () => {
    const row = (key: string, createdAt: Date) => ({
      scope: 'test',
      actor_id: 1,
      key,
      request_hash: Buffer.from('x'),
      created_at: createdAt,
    });
    await h.admin
      .insertInto('sales.idempotency_keys')
      .values([
        row('old', new Date(h.clock.now().getTime() - 49 * 3_600_000)),
        row('new', h.clock.now()),
      ])
      .execute();
    const job = idempotencyCleanupJob({ clock: h.clock });
    expect(await job.run(h.db)).toEqual({ deleted: 1 });
    expect(await job.run(h.db)).toBeNull();
  });

  it('drops PIN failures older than 24 h', async () => {
    const device = await h.pair('POS-01');
    const wrong = await h.call('POST', '/session', {
      device,
      body: { terminalCode: 'POS-01', cashierCode: CASHIERS.ramesh.code, pin: '0000' },
    });
    expect(wrong.json()).toMatchObject({ error: { code: 'WRONG_PIN' } });
    const job = pinFailureCleanupJob({ clock: h.clock });
    expect(await job.run(h.db)).toBeNull();
    h.clock.advance(25 * 3_600_000);
    expect(await job.run(h.db)).toEqual({ deleted: 1 });
  });
});

describe('session ender (06 §B.8)', () => {
  it('ends sessions an Admin assignment no longer allows, on both counters', async () => {
    await h.counter('POS-01', 'ramesh');
    await h.counter('POS-02', 'pooja');
    const ender = createSessionEnder({
      db: h.db,
      outbox,
      clock: h.clock,
      logger: h.container.logger,
    });
    await ender.poll();
    expect(await openSessions()).toHaveLength(2);

    // What Admin does: assign Ramesh to Counter 2, then publish terminal.updated.
    await h.admin
      .updateTable('staff.terminals')
      .set({ assigned_cashier_id: fx.cashiers.ramesh })
      .where('code', '=', 'POS-02')
      .execute();
    await h.admin
      .insertInto('platform.app_events')
      .values({
        type: 'terminal.updated',
        entity_type: 'terminal',
        entity_id: 'POS-02',
        source_app: 'admin',
        terminal_id: fx.terminals['POS-02'],
        payload: JSON.stringify({
          terminalCode: 'POS-02',
          changes: ['assigned_cashier'],
          assignedCashierCode: CASHIERS.ramesh.code,
          locked: false,
        }),
      })
      .execute();
    await ender.poll();

    expect(await openSessions()).toHaveLength(0);
    const ended = await h.events('session.ended');
    expect(ended.map((e) => e.payload)).toEqual([
      expect.objectContaining({ reason: 'reassigned' }),
      expect.objectContaining({ reason: 'reassigned' }),
    ]);
    await ender.poll();
    expect(await h.events('session.ended')).toHaveLength(2);
  });

  it('ignores events it does not act on', async () => {
    await h.counter();
    const ender = createSessionEnder({
      db: h.db,
      outbox,
      clock: h.clock,
      logger: h.container.logger,
    });
    await ender.poll();
    await h.admin
      .insertInto('platform.app_events')
      .values({
        type: 'terminal.updated',
        entity_type: 'terminal',
        entity_id: 'POS-01',
        source_app: 'admin',
        payload: JSON.stringify({ bad: true }),
      })
      .execute();
    await ender.poll();
    expect(await openSessions()).toHaveLength(1);
  });

  /** Admin's "assign Ramesh to Counter 2" event, as admin-api writes it. */
  const assignRameshToCounter2 = async (db: Harness['admin']) => {
    await db
      .updateTable('staff.terminals')
      .set({ assigned_cashier_id: fx.cashiers.ramesh })
      .where('code', '=', 'POS-02')
      .execute();
    await db
      .insertInto('platform.app_events')
      .values({
        type: 'terminal.updated',
        entity_type: 'terminal',
        entity_id: 'POS-02',
        source_app: 'admin',
        terminal_id: fx.terminals['POS-02'],
        payload: JSON.stringify({
          terminalCode: 'POS-02',
          changes: ['assigned_cashier'],
          assignedCashierCode: CASHIERS.ramesh.code,
          locked: false,
        }),
      })
      .execute();
  };
  const otherEvent = () =>
    h.admin
      .insertInto('platform.app_events')
      .values({
        type: 'stock.changed',
        entity_type: 'product',
        entity_id: '1',
        source_app: 'pos',
        payload: '{}',
      })
      .execute();
  const rameshOnCounter1 = () =>
    h.admin
      .selectFrom('sales.terminal_sessions')
      .select(['ended_at', 'ended_reason'])
      .where('terminal_id', '=', fx.terminals['POS-01'])
      .where('cashier_id', '=', fx.cashiers.ramesh)
      .executeTakeFirstOrThrow();

  it('does not skip an Admin event that commits after a later one (review F-03)', async () => {
    await h.counter('POS-01', 'ramesh');
    const ender = createSessionEnder({
      db: h.db,
      outbox,
      clock: h.clock,
      logger: h.container.logger,
    });
    await ender.poll();

    // Admin's transaction takes the lower seq, then a POS event takes the next one and commits first.
    const gate = deferred();
    const written = deferred();
    const adminTx = h.admin.transaction().execute(async (trx) => {
      await assignRameshToCounter2(trx);
      written.resolve();
      await gate.promise;
    });
    await written.promise;
    await otherEvent();
    await ender.poll();
    gate.resolve();
    await adminTx;
    await ender.poll();

    // A11: the assigned cashier's session on another counter ends.
    expect(await rameshOnCounter1()).toMatchObject({ ended_reason: 'reassigned' });
  });

  it('gives up on a missing seq (a rolled-back event) after a short wait', async () => {
    await h.counter('POS-01', 'ramesh');
    const ender = createSessionEnder({
      db: h.db,
      outbox,
      clock: h.clock,
      logger: h.container.logger,
    });
    await ender.poll();
    await h.admin
      .transaction()
      .execute(async (trx) => {
        await otherEventIn(trx);
        throw new Error('roll back');
      })
      .catch(() => undefined);
    await assignRameshToCounter2(h.admin);

    await ender.poll();
    expect(await rameshOnCounter1()).toMatchObject({ ended_reason: null });
    h.clock.advance(2_100);
    await ender.poll();
    expect(await rameshOnCounter1()).toMatchObject({ ended_reason: 'reassigned' });
  });

  const otherEventIn = (db: Harness['admin']) =>
    db
      .insertInto('platform.app_events')
      .values({
        type: 'stock.changed',
        entity_type: 'product',
        entity_id: '1',
        source_app: 'pos',
        payload: '{}',
      })
      .execute();
});

/** The app on a real port (SSE needs a socket); listens once per file. */
async function serverPort(): Promise<number> {
  if (!h.app.server.listening) await h.app.listen({ port: 0, host: '127.0.0.1' });
  const bound = h.app.server.address();
  if (bound === null || typeof bound === 'string') throw new Error('not listening on a port');
  return bound.port;
}

describe('GET /events (06 §B.10)', () => {
  /** Reads the stream until `done` says it has what it needs, or 5 s pass. */
  async function readUntil(body: ReadableStream<Uint8Array>, done: (text: string) => boolean) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const deadline = Date.now() + 5_000;
    while (!done(text) && Date.now() < deadline) {
      h.container.events.wake();
      const next = await Promise.race([
        reader.read(),
        new Promise<null>((resolve) =>
          setTimeout(() => {
            resolve(null);
          }, 200),
        ),
      ]);
      if (next?.value) text += decoder.decode(next.value, { stream: true });
      if (next?.done) break;
    }
    await reader.cancel();
    return text;
  }

  it('streams counter events without cost, and only its own session.ended', async () => {
    const port = await serverPort();

    const one = await h.counter('POS-01', 'ramesh');
    await h.counter('POS-02', 'pooja');
    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${String(port)}/api/pos/v1/events/stream`, {
      headers: { cookie: `vp_pos_device=${one.device}` },
      signal: controller.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    if (!res.body) throw new Error('no stream body');

    await h.call('POST', '/sales', { ...one, body: saleBody(fx) });
    // Admin locks both counters; each stream hears only about its own counter.
    await h.admin.updateTable('staff.terminals').set({ locked: true }).execute();
    await sessionSweepJob({ clock: h.clock, outbox }).run(h.db);

    const text = await readUntil(res.body, (t) => t.includes('event: session.ended'));
    controller.abort();
    expect(text).toContain('event: bill.completed');
    expect(text).not.toMatch(/cost|margin/i);
    const ended = text.split('\n\n').filter((f) => f.includes('event: session.ended'));
    expect(ended).toHaveLength(1);
    expect(ended[0]).toContain('"terminalCode":"POS-01"');
  });

  it("closes an unpaired device's stream at once, not at the 30 s check (review F-06)", async () => {
    const port = await serverPort();
    const one = await h.counter('POS-01', 'ramesh');
    const res = await fetch(`http://127.0.0.1:${String(port)}/api/pos/v1/events/stream`, {
      headers: { cookie: `vp_pos_device=${one.device}` },
    });
    if (!res.body) throw new Error('no stream body');
    const reader = res.body.getReader();
    // The app's own ender remembers a seq from before this test's reset (which restarts the
    // outbox seq), so this test runs an ender wired to the app's hub as the container wires it.
    const ender = createSessionEnder({
      db: h.db,
      outbox,
      clock: h.clock,
      logger: h.container.logger,
      onDevicesChanged: () => {
        void h.container.events.hub.revalidate();
      },
    });
    await ender.poll();

    // What Admin's "reset devices" does: bump device_epoch and publish terminal.updated.
    await h.admin
      .updateTable('staff.terminals')
      .set({ device_epoch: sql`device_epoch + 1` })
      .where('code', '=', 'POS-01')
      .execute();
    await h.admin
      .insertInto('platform.app_events')
      .values({
        type: 'terminal.updated',
        entity_type: 'terminal',
        entity_id: 'POS-01',
        source_app: 'admin',
        terminal_id: fx.terminals['POS-01'],
        payload: JSON.stringify({
          terminalCode: 'POS-01',
          changes: ['device_epoch'],
          assignedCashierCode: null,
          locked: false,
        }),
      })
      .execute();

    const started = Date.now();
    let ended = false;
    while (!ended && Date.now() - started < 5_000) {
      await ender.poll();
      const next = await Promise.race([
        reader.read(),
        new Promise<null>((resolve) =>
          setTimeout(() => {
            resolve(null);
          }, 200),
        ),
      ]);
      ended = next?.done === true;
    }
    expect(ended).toBe(true);
    expect((await h.call('GET', '/events/stream', { device: one.device })).statusCode).toBe(401);
  });

  it('needs a paired device', async () => {
    expect((await h.call('GET', '/events/stream')).statusCode).toBe(401);
  });
});
