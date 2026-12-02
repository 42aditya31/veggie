import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  appError,
  type IdempotencyKey,
  type IdempotencyStore,
  registerErrorHandling,
  registerIdempotency,
  type StoredResponse,
} from '../src';

const KEY = '3f2b8c1e-7d4a-4f6b-9c2d-1a5e8b7c6d40';
const MESSAGES = {
  missingKey: 'Refresh and try again.',
  reused: 'This request was already sent with different details.',
  inProgress: 'This request is still being saved. Try again in a moment.',
};

/** A store kept in memory, as the database table would keep it. */
function memoryStore(): IdempotencyStore & { rows: Map<string, StoredResponse> } {
  const rows = new Map<string, StoredResponse>();
  const id = (k: IdempotencyKey) => `${k.scope}|${String(k.actorId)}|${k.key}`;
  return {
    rows,
    begin: (k, requestHash) => {
      if (rows.has(id(k))) return Promise.resolve(false);
      rows.set(id(k), { requestHash, statusCode: null, responseBody: null });
      return Promise.resolve(true);
    },
    find: (k) => Promise.resolve(rows.get(id(k))),
    complete: (k, statusCode, responseBody) => {
      const row = rows.get(id(k));
      if (row) rows.set(id(k), { ...row, statusCode, responseBody });
      return Promise.resolve();
    },
    forget: (k) => {
      rows.delete(id(k));
      return Promise.resolve();
    },
  };
}

function build(store = memoryStore()) {
  const app = Fastify({ logger: false });
  registerErrorHandling(app);
  registerIdempotency(app, { store, actorId: () => 7, messages: MESSAGES, waitMs: 1 });
  let runs = 0;
  app.post('/payments/:code', { config: { idempotency: true } }, async (req, reply) => {
    runs += 1;
    const { amount } = z.object({ amount: z.number() }).parse(req.body);
    if (amount === 0) throw appError('VALIDATION_FAILED', 'Enter an amount.');
    if (amount < 0) throw new Error('database went away');
    return reply.code(201).send({ paid: amount, run: runs });
  });
  const pay = (amount: number, key: string | null = KEY, code = 'EMP-003') =>
    app.inject({
      method: 'POST',
      url: `/payments/${code}`,
      headers: key === null ? {} : { 'idempotency-key': key },
      payload: { amount },
    });
  return { app, store, pay, runs: () => runs };
}

describe('registerIdempotency (13 §6)', () => {
  it('runs the first request and replays its answer for the same key and details', async () => {
    const { pay, runs } = build();

    const first = await pay(500);
    const again = await pay(500);

    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(201);
    expect(again.json()).toEqual(first.json());
    expect(again.headers['idempotent-replayed']).toBe('true');
    expect(runs()).toBe(1);
  });

  it('refuses the same key with different details, including another path', async () => {
    const { pay } = build();
    await pay(500);

    const changedBody = await pay(600);
    const otherEmployee = await pay(500, KEY, 'EMP-004');

    for (const res of [changedBody, otherEmployee]) {
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({
        error: { code: 'IDEMPOTENCY_KEY_REUSED', message: MESSAGES.reused },
      });
    }
  });

  it('needs a UUID key', async () => {
    const { pay } = build();
    for (const key of [null, 'not-a-uuid']) {
      const res = await pay(500, key);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({
        error: {
          code: 'VALIDATION_FAILED',
          message: MESSAGES.missingKey,
          details: { fieldErrors: { 'headers.idempotency-key': MESSAGES.missingKey } },
        },
      });
    }
  });

  it('replays a business refusal too, but forgets a server error so a retry runs', async () => {
    const { pay, runs } = build();

    expect((await pay(0)).statusCode).toBe(400);
    expect((await pay(0)).statusCode).toBe(400);
    expect(runs()).toBe(1);

    const otherKey = '9a1c3e5f-2b4d-4f6a-8c0e-1d3f5a7b9c2e';
    expect((await pay(-1, otherKey)).statusCode).toBe(500);
    expect((await pay(-1, otherKey)).statusCode).toBe(500);
    expect(runs()).toBe(3);
  });

  it('answers 409 with inProgress while a request with the same key is still running', async () => {
    const store = memoryStore();
    const { pay } = build(store);
    await store.begin(
      { scope: 'POST /payments/:code', actorId: 7, key: KEY },
      Buffer.from('a different hash'),
    );
    const first = await pay(500);
    expect(first.statusCode).toBe(409);

    // Same details as a request still running: wait briefly, then report it as in progress.
    const running = memoryStore();
    const app2 = build(running);
    await app2.pay(500, '5e7a9c1b-3d5f-4a7c-9e1b-3d5f7a9c1b3d');
    const row = [...running.rows.values()][0];
    if (row) row.statusCode = null;
    const busy = await app2.pay(500, '5e7a9c1b-3d5f-4a7c-9e1b-3d5f7a9c1b3d');
    expect(busy.statusCode).toBe(409);
    expect(busy.json()).toMatchObject({
      error: {
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: MESSAGES.inProgress,
        details: { inProgress: true },
      },
    });
  });
});
