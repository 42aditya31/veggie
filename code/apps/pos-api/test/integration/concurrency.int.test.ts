import { createHash, randomUUID } from 'node:crypto';

import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createOutboxRepository } from '@/modules/outbox/outbox.repository';
import { closeInvalidSessions } from '@/modules/session/session-closer';

import { type Fixtures, type Harness, openHarness, saleBody } from '../helpers/harness';

/**
 * 06 §F.6: parallel requests on separate pool connections against real PostgreSQL; each test
 * checks the rows left behind, not only the status codes.
 */
let h: Harness;
let fx: Fixtures;

beforeAll(async () => {
  h = await openHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  fx = await h.reset();
});

const txnFor = (terminal: string, i: number) =>
  `${terminal}-${(1_000_000_000 + i).toString(36)}-${randomUUID().slice(0, 4)}`;

describe('concurrency (06 §F.6)', () => {
  it('CC-1 last stock unit: both sales succeed, stock −1000, mismatch raised once', async () => {
    await h.admin
      .updateTable('inventory.stock_levels')
      .set({ on_hand_milli: 1000 })
      .where('product_id', '=', fx.products.tomato)
      .execute();
    const one = await h.counter('POS-01', 'ramesh');
    const two = await h.counter('POS-02', 'pooja');
    const line = [
      { productId: fx.products.tomato, qtyMilli: 1000, unitPricePaise: 4000, entryMode: 'scale' },
    ];
    const [a, b] = await Promise.all([
      h.call('POST', '/sales', {
        ...one,
        body: saleBody(fx, { txn: txnFor('POS-01', 1), lines: line, expectedTotalPaise: 4000 }),
      }),
      h.call('POST', '/sales', {
        ...two,
        body: saleBody(fx, { txn: txnFor('POS-02', 1), lines: line, expectedTotalPaise: 4000 }),
      }),
    ]);
    expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
    const numbers = [
      a.json<{ billNo: string }>().billNo,
      b.json<{ billNo: string }>().billNo,
    ].sort();
    expect(numbers).toEqual(['VP-C-2627-000001', 'VP-C-2627-000002']);
    const level = await h.admin
      .selectFrom('inventory.stock_levels')
      .selectAll()
      .where('product_id', '=', fx.products.tomato)
      .executeTakeFirstOrThrow();
    expect(level).toMatchObject({ on_hand_milli: -1000, mismatch: true });
    expect(
      await h.admin.selectFrom('inventory.stock_movements').selectAll().execute(),
    ).toHaveLength(2);
  });

  it('CC-2 double submit: 10 parallel sales with one txn make one bill', async () => {
    const counter = await h.counter();
    const body = saleBody(fx);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => h.call('POST', '/sales', { ...counter, body })),
    );
    const codes = results.map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 200, 200, 200, 200, 200, 200, 200, 200, 201]);
    expect(new Set(results.map((r) => r.json<{ billNo: string }>().billNo))).toEqual(
      new Set(['VP-C-2627-000001']),
    );
    expect(await h.admin.selectFrom('sales.bills').selectAll().execute()).toHaveLength(1);
    expect(
      await h.admin.selectFrom('inventory.stock_movements').selectAll().execute(),
    ).toHaveLength(1);
    const customer = await h.admin
      .selectFrom('customers.customers')
      .select('visits')
      .executeTakeFirstOrThrow();
    expect(customer.visits).toBe(1);
    const series = await h.admin
      .selectFrom('platform.number_series')
      .select('next_value')
      .where('series_key', '=', 'VP-C')
      .where('fy_code', '=', '2627')
      .executeTakeFirstOrThrow();
    expect(series.next_value).toBe(2);
  });

  it('CC-3 concurrent edits with the same expectRev: one wins, one conflicts', async () => {
    const one = await h.counter('POS-01', 'ramesh');
    await h.call('POST', '/sales', { ...one, body: saleBody(fx) });
    const two = await h.pair('POS-02');
    const sunita = { device: two, sid: await h.signIn(two, 'POS-02', 'sunita') };
    const body = {
      expectRev: 1,
      reason: 'wrong_quantity',
      lines: [{ lineNo: 1, qtyMilli: 500 }],
      settlementMode: 'cash',
    };
    const [a, b] = await Promise.all([
      h.call('POST', '/bills/VP-C-2627-000001/edits', {
        ...one,
        body,
        headers: { 'idempotency-key': randomUUID() },
      }),
      h.call('POST', '/bills/VP-C-2627-000001/edits', {
        ...sunita,
        body,
        headers: { 'idempotency-key': randomUUID() },
      }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
    const loser = [a, b].find((r) => r.statusCode === 409);
    expect(loser?.json()).toMatchObject({
      error: { code: 'BILL_REVISION_CONFLICT', details: { bill: { rev: 2 } } },
    });
    expect(await h.admin.selectFrom('sales.bill_edits').selectAll().execute()).toHaveLength(1);
    expect(await h.admin.selectFrom('sales.credit_notes').selectAll().execute()).toHaveLength(1);
    const refunds = await h.admin
      .selectFrom('sales.bill_payments')
      .selectAll()
      .where('direction', '=', 'refund')
      .execute();
    expect(refunds).toHaveLength(1);
  });

  it('CC-4 same cashier, two counters at once: exactly one open session', async () => {
    const one = await h.pair('POS-01');
    const two = await h.pair('POS-02');
    const body = (t: string) => ({ terminalCode: t, cashierCode: 'CSH-001', pin: '1111' });
    const [a, b] = await Promise.all([
      h.call('POST', '/session', { device: one, body: body('POS-01') }),
      h.call('POST', '/session', { device: two, body: body('POS-02') }),
    ]);
    expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
    const open = await h.admin
      .selectFrom('sales.terminal_sessions')
      .selectAll()
      .where('ended_at', 'is', null)
      .execute();
    expect(open).toHaveLength(1);
    const ended = await h.admin
      .selectFrom('sales.terminal_sessions')
      .selectAll()
      .where('ended_at', 'is not', null)
      .execute();
    expect(ended.map((s) => s.ended_reason)).toEqual(['signed_in_elsewhere']);
    expect(await h.events('session.ended')).toHaveLength(1);
  });

  it('CC-5 two cashiers, one counter at once: exactly one open session there', async () => {
    const one = await h.pair('POS-01');
    const [a, b] = await Promise.all([
      h.call('POST', '/session', {
        device: one,
        body: { terminalCode: 'POS-01', cashierCode: 'CSH-001', pin: '1111' },
      }),
      h.call('POST', '/session', {
        device: one,
        body: { terminalCode: 'POS-01', cashierCode: 'CSH-002', pin: '2222' },
      }),
    ]);
    expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
    const open = await h.admin
      .selectFrom('sales.terminal_sessions')
      .selectAll()
      .where('ended_at', 'is', null)
      .execute();
    expect(open).toHaveLength(1);
    const ended = await h.admin
      .selectFrom('sales.terminal_sessions')
      .select('ended_reason')
      .where('ended_at', 'is not', null)
      .execute();
    expect(ended).toEqual([{ ended_reason: 'taken_over' }]);
  });

  it('CC-6 sale vs Admin lock: never a bill after its session ended', async () => {
    const counter = await h.counter();
    const sale = h.call('POST', '/sales', { ...counter, body: saleBody(fx) });
    const lock = (async () => {
      await h.admin
        .updateTable('staff.terminals')
        .set({ locked: true })
        .where('code', '=', 'POS-01')
        .execute();
      await h.admin
        .transaction()
        .execute((trx) => closeInvalidSessions(trx, createOutboxRepository(), h.clock.now()));
    })();
    const [res] = await Promise.all([sale, lock]);
    expect([201, 401]).toContain(res.statusCode);
    const bad = await sql<{ n: string }>`
      select count(*)::text as n from sales.bills b join sales.terminal_sessions s on s.id = b.session_id
       where s.ended_at is not null and b.created_at > s.ended_at`.execute(h.admin);
    expect(bad.rows[0]?.n).toBe('0');
  });

  it('CC-7 numbering under load: 3 counters × 50 parallel sales are numbered 1…150, no gaps', async () => {
    // A third counter for this test only, paired with its own code.
    const owner = await h.admin
      .selectFrom('platform.admin_users')
      .select('id')
      .where('role', '=', 'owner')
      .executeTakeFirstOrThrow();
    const pos3 = await h.admin
      .insertInto('staff.terminals')
      .values({ code: 'POS-03', name: 'Counter 3', location: 'Back', printer_width_mm: 58 })
      .returning('id')
      .executeTakeFirstOrThrow();
    await h.admin
      .insertInto('staff.terminal_pairing_codes')
      .values({
        terminal_id: pos3.id,
        code_hash: createHash('sha256').update('M3XK7QPA').digest(),
        expires_at: new Date(h.clock.now().getTime() + 15 * 60_000),
        created_by_user_id: owner.id,
      })
      .execute();
    const paired = await h.call('POST', '/device/pairing', {
      body: { pairingCode: 'M3XK7QPA' },
      ip: '10.77.0.3',
    });
    const device3 = h.cookieOf(paired, 'vp_pos_device');
    if (device3 === undefined) throw new Error(`pairing failed: ${paired.body}`);

    const counters = [
      { terminal: 'POS-01', caller: await h.counter('POS-01', 'ramesh') },
      { terminal: 'POS-02', caller: await h.counter('POS-02', 'pooja') },
      {
        terminal: 'POS-03',
        caller: { device: device3, sid: await h.signIn(device3, 'POS-03', 'sunita') },
      },
    ];
    const runs = Array.from({ length: 150 }, (_, i) => {
      const counter = counters[i % 3];
      if (!counter) throw new Error('no counter');
      const { terminal, caller } = counter;
      return h.call('POST', '/sales', {
        ...caller,
        body: saleBody(fx, { txn: txnFor(terminal, i) }),
      });
    });
    const results = await Promise.all(runs);
    expect(results.filter((r) => r.statusCode !== 201).map((r) => r.body)).toEqual([]);
    const numbers = (
      await h.admin.selectFrom('sales.bills').select('bill_no').orderBy('bill_no').execute()
    ).map((b) => b.bill_no);
    expect(numbers).toEqual(
      Array.from({ length: 150 }, (_, i) => `VP-C-2627-${String(i + 1).padStart(6, '0')}`),
    );
  });

  it('CC-8 deadlock freedom: sales and refund edits over the same products', async () => {
    const one = await h.counter('POS-01', 'sunita');
    const lines = [
      { productId: fx.products.onion, qtyMilli: 100, unitPricePaise: 3000, entryMode: 'scale' },
      { productId: fx.products.tomato, qtyMilli: 100, unitPricePaise: 4000, entryMode: 'scale' },
    ];
    for (let i = 0; i < 10; i += 1) {
      await h.call('POST', '/sales', {
        ...one,
        body: saleBody(fx, { txn: txnFor('POS-01', i), lines, expectedTotalPaise: 700 }),
      });
    }
    const two = await h.counter('POS-02', 'pooja');
    const work = [
      ...Array.from({ length: 10 }, (_, i) =>
        h.call('POST', '/sales', {
          ...two,
          body: saleBody(fx, {
            txn: txnFor('POS-02', i),
            lines: [...lines].reverse(),
            expectedTotalPaise: 700,
          }),
        }),
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        h.call('POST', `/bills/VP-C-2627-${String(i + 1).padStart(6, '0')}/edits`, {
          ...one,
          body: {
            expectRev: 1,
            reason: 'wrong_quantity',
            lines: [
              { lineNo: 1, qtyMilli: 0 },
              { lineNo: 2, qtyMilli: 0 },
            ],
            settlementMode: 'cash',
          },
          headers: { 'idempotency-key': randomUUID() },
        }),
      ),
    ];
    const results = await Promise.all(work);
    expect(results.map((r) => r.statusCode).filter((s) => s >= 500)).toEqual([]);
    const moves = await sql<{ product_id: number; total: string }>`
      select product_id, sum(delta_milli)::text as total from inventory.stock_movements group by product_id`.execute(
      h.admin,
    );
    for (const m of moves.rows) {
      const level = await h.admin
        .selectFrom('inventory.stock_levels')
        .select('on_hand_milli')
        .where('product_id', '=', m.product_id)
        .executeTakeFirstOrThrow();
      const start = m.product_id === fx.products.tomato ? 18_500 : 1000;
      expect(level.on_hand_milli).toBe(start + Number(m.total));
    }
  });

  it('CC-9 one Idempotency-Key twice in parallel: one edit', async () => {
    const counter = await h.counter();
    await h.call('POST', '/sales', { ...counter, body: saleBody(fx) });
    const key = randomUUID();
    const body = {
      expectRev: 1,
      reason: 'wrong_quantity',
      lines: [{ lineNo: 1, qtyMilli: 500 }],
      settlementMode: 'cash',
    };
    const results = await Promise.all(
      [0, 1].map(() =>
        h.call('POST', '/bills/VP-C-2627-000001/edits', {
          ...counter,
          body,
          headers: { 'idempotency-key': key },
        }),
      ),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual(expect.arrayContaining([201]));
    for (const r of results) expect([200, 201, 409]).toContain(r.statusCode);
    expect(await h.admin.selectFrom('sales.bill_edits').selectAll().execute()).toHaveLength(1);
  });

  it('CC-10 session closers race: one end, one pair of events', async () => {
    const counter = await h.counter();
    await h.admin
      .updateTable('staff.terminals')
      .set({ locked: true })
      .where('code', '=', 'POS-01')
      .execute();
    const outbox = createOutboxRepository();
    await Promise.all([
      h.call('GET', '/session', counter),
      h.db.transaction().execute((trx) => closeInvalidSessions(trx, outbox, h.clock.now())),
      h.db.transaction().execute((trx) => closeInvalidSessions(trx, outbox, h.clock.now())),
    ]);
    expect(await h.events('session.ended')).toHaveLength(1);
    const changes = (await h.events('terminal_session.changed')).map((e) => e.payload);
    expect(changes.filter((p) => JSON.stringify(p).includes('"change":"ended"'))).toHaveLength(1);
  });
});
