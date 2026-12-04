import type { Database } from '@vp/database';
import { type IdempotencyKey, type IdempotencyStore, registerIdempotency } from '@vp/server-core';
import type { FastifyInstance } from 'fastify';

import { IDEMPOTENCY_MESSAGES } from '@/shared/errors';

/** The POS's `Idempotency-Key` store, `sales.idempotency_keys` (06 §D.4), keys per cashier. */
export function createIdempotencyStore(db: Database): IdempotencyStore {
  const scoped = (id: IdempotencyKey) =>
    db
      .selectFrom('sales.idempotency_keys')
      .where('scope', '=', id.scope)
      .where('actor_id', '=', id.actorId)
      .where('key', '=', id.key);

  return {
    async begin(id, requestHash) {
      const row = await db
        .insertInto('sales.idempotency_keys')
        .values({ scope: id.scope, actor_id: id.actorId, key: id.key, request_hash: requestHash })
        .onConflict((oc) => oc.constraint('sales_idempotency_keys_pkey').doNothing())
        .returning('key')
        .executeTakeFirst();
      return row !== undefined;
    },

    async find(id) {
      const row = await scoped(id)
        .select(['request_hash', 'status_code', 'response_body'])
        .executeTakeFirst();
      return row
        ? {
            requestHash: row.request_hash,
            statusCode: row.status_code,
            responseBody: row.response_body,
          }
        : undefined;
    },

    async complete(id, statusCode, responseBody) {
      await db
        .updateTable('sales.idempotency_keys')
        .set({ status_code: statusCode, response_body: JSON.stringify(responseBody) })
        .where('scope', '=', id.scope)
        .where('actor_id', '=', id.actorId)
        .where('key', '=', id.key)
        .where('status_code', 'is', null)
        .execute();
    },

    async forget(id) {
      await db
        .deleteFrom('sales.idempotency_keys')
        .where('scope', '=', id.scope)
        .where('actor_id', '=', id.actorId)
        .where('key', '=', id.key)
        .execute();
    },
  };
}

/** `Idempotency-Key` on routes with `config.idempotency` (06 §B.2 step 9, §D.4). */
export function registerPosIdempotency(api: FastifyInstance, db: Database): void {
  registerIdempotency(api, {
    store: createIdempotencyStore(db),
    actorId: (req) => req.actor?.cashierId ?? null,
    messages: IDEMPOTENCY_MESSAGES,
  });
}
