import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import type { FastifyInstance, FastifyRequest } from 'fastify';

import { appError } from './errors';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** The route takes an `Idempotency-Key` header (13 §6). Taken from the contract. */
    idempotency?: boolean;
  }
  interface FastifyRequest {
    /** Set while a request with a new key runs, so its answer can be stored. */
    idempotencyKey: IdempotencyKey | null;
  }
}

/** One key: unique per route, per signed-in user or device, per key. */
export interface IdempotencyKey {
  scope: string;
  actorId: number;
  key: string;
}

export interface StoredResponse {
  requestHash: Buffer;
  /** Null while the first request with this key is still running. */
  statusCode: number | null;
  responseBody: unknown;
}

/** Where an app keeps its keys: Admin in `platform.idempotency_keys`, POS in its own table. */
export interface IdempotencyStore {
  /** Records the key as running; false when the key is already recorded. */
  begin(id: IdempotencyKey, requestHash: Buffer): Promise<boolean>;
  find(id: IdempotencyKey): Promise<StoredResponse | undefined>;
  complete(id: IdempotencyKey, statusCode: number, responseBody: unknown): Promise<void>;
  /** Forgets a key whose request failed with a 5xx, so a retry runs again. */
  forget(id: IdempotencyKey): Promise<void>;
}

export interface IdempotencyOptions {
  store: IdempotencyStore;
  /** The signed-in user or device the keys belong to. */
  actorId: (req: FastifyRequest) => number | null;
  /** Each app's copy (04 §C.0.3 for the Admin). */
  messages: { missingKey: string; reused: string; inProgress: string };
  /** How long to wait for a request with the same key that is still running (04 §B.6). */
  waitMs?: number;
}

/** A UUID v4, generated once per user action by the api client (03 §B.10.3). */
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The request's identity: same route, same path, query and body (keys in schema order). */
function requestHash(req: FastifyRequest): Buffer {
  return createHash('sha256')
    .update(JSON.stringify({ params: req.params, query: req.query, body: req.body ?? null }))
    .digest();
}

/**
 * `Idempotency-Key` for routes declaring `config.idempotency` (13 §6): the first request with a
 * key runs and its answer is stored; the same key with the same request gets that answer again
 * (header `Idempotent-Replayed: true`); the same key with another request gets `409
 * IDEMPOTENCY_KEY_REUSED`. A 5xx is not stored, so a retry runs again. Runs as a preHandler,
 * after the session, permission and body checks, so refused requests use no key.
 */
export function registerIdempotency(app: FastifyInstance, options: IdempotencyOptions): void {
  const { store, messages } = options;
  const waitMs = options.waitMs ?? 200;

  app.decorateRequest('idempotencyKey', null);

  app.addHook('preHandler', async (req, reply) => {
    if (req.routeOptions.config.idempotency !== true) return;
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !UUID_V4.test(key)) {
      throw appError('VALIDATION_FAILED', messages.missingKey, {
        fieldErrors: { 'headers.idempotency-key': messages.missingKey },
      });
    }
    const actorId = options.actorId(req);
    if (actorId === null) throw new Error('idempotency needs a signed-in actor');
    const id: IdempotencyKey = {
      scope: `${req.method} ${req.routeOptions.url ?? req.url}`,
      actorId,
      key,
    };
    const hash = requestHash(req);

    if (await store.begin(id, hash)) {
      req.idempotencyKey = id;
      return;
    }
    let stored = await store.find(id);
    if (stored?.statusCode === null) {
      // A request with this key is still running: give it a moment to finish (04 §B.6).
      await sleep(waitMs);
      stored = await store.find(id);
    }
    if (!stored) {
      // Forgotten after a server error in between: run this one.
      if (await store.begin(id, hash)) {
        req.idempotencyKey = id;
        return;
      }
      throw appError('IDEMPOTENCY_KEY_REUSED', messages.inProgress, { inProgress: true });
    }
    if (!stored.requestHash.equals(hash)) throw appError('IDEMPOTENCY_KEY_REUSED', messages.reused);
    if (stored.statusCode === null) {
      throw appError('IDEMPOTENCY_KEY_REUSED', messages.inProgress, { inProgress: true });
    }
    await reply
      .code(stored.statusCode)
      .header('idempotent-replayed', 'true')
      .send(stored.responseBody);
    return reply;
  });

  app.addHook('onSend', async (req, reply, payload) => {
    const id = req.idempotencyKey;
    if (!id) return payload;
    req.idempotencyKey = null;
    if (reply.statusCode >= 500) {
      await store.forget(id);
    } else {
      const body: unknown =
        typeof payload === 'string' && payload !== '' ? JSON.parse(payload) : null;
      await store.complete(id, reply.statusCode, body);
    }
    return payload;
  });
}
