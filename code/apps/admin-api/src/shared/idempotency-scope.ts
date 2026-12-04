import { AsyncLocalStorage } from 'node:async_hooks';

import type { Database } from '@vp/database';
import type { IdempotencyKey } from '@vp/server-core';
import type { FastifyInstance } from 'fastify';

import { completeKey } from './repositories/idempotency.repository';

/** The answer a request with a new `Idempotency-Key` still has to save (review F-04). */
export interface PendingAnswer {
  id: IdempotencyKey;
  /** The route's success status, from its response schema. */
  statusCode: number;
  saved: boolean;
}

/** Follows one request through its handler and the services it calls. */
export const idempotencyScope = new AsyncLocalStorage<{ pending: PendingAnswer | null }>();

/**
 * Opens the scope for every request, and fills it once the `@vp/server-core` plugin has taken a
 * new key: register right after that plugin.
 */
export function registerIdempotencyScope(api: FastifyInstance): void {
  api.addHook('onRequest', (_req, _reply, done) => {
    idempotencyScope.run({ pending: null }, done);
  });
  api.addHook('preHandler', (req, _reply, done) => {
    const store = idempotencyScope.getStore();
    const id = req.idempotencyKey;
    const statuses = Object.keys(req.routeOptions.schema?.response ?? {}).map(Number);
    const statusCode = statuses.find((s) => s >= 200 && s < 300);
    if (store && id && statusCode !== undefined) {
      store.pending = { id, statusCode, saved: false };
    }
    done();
  });
}

/**
 * Inside the command's transaction: saves its result as the key's answer, so the answer commits
 * with the change or not at all. The plugin's own save after the response then finds it done.
 */
export async function saveAnswerIn(trx: Database, result: unknown): Promise<void> {
  const pending = idempotencyScope.getStore()?.pending;
  if (!pending || pending.saved) return;
  await completeKey(trx, pending.id, pending.statusCode, result);
  pending.saved = true;
}
