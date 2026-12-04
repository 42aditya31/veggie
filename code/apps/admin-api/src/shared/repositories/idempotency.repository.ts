import type { Database } from '@vp/database';
import type { IdempotencyKey, IdempotencyStore } from '@vp/server-core';

/**
 * Saves a key's answer, once: a later call (the plugin's, after the response) changes nothing.
 * Called inside the command's transaction when it has one (shared/idempotency-scope.ts).
 */
export async function completeKey(
  db: Database,
  id: IdempotencyKey,
  statusCode: number,
  responseBody: unknown,
): Promise<void> {
  await db
    .updateTable('platform.idempotency_keys')
    .set({ status_code: statusCode, response_body: JSON.stringify(responseBody) })
    .where('scope', '=', id.scope)
    .where('actor_id', '=', id.actorId)
    .where('key', '=', id.key)
    .where('status_code', 'is', null)
    .execute();
}

/**
 * The Admin's `Idempotency-Key` store, `platform.idempotency_keys` (13 §6, 04 §B.2 step 9). Each
 * key is taken in a statement of its own, so a parallel retry sees it at once; the answer is saved
 * inside the command's transaction (review F-04). The `idempotency-cleanup` job deletes keys older than 48 h (04 §B.8).
 */
export function createIdempotencyStore(db: Database): IdempotencyStore {
  const where = (id: IdempotencyKey) =>
    db
      .selectFrom('platform.idempotency_keys')
      .where('scope', '=', id.scope)
      .where('actor_id', '=', id.actorId)
      .where('key', '=', id.key);

  return {
    async begin(id, requestHash) {
      const row = await db
        .insertInto('platform.idempotency_keys')
        .values({ scope: id.scope, actor_id: id.actorId, key: id.key, request_hash: requestHash })
        .onConflict((oc) => oc.constraint('idempotency_keys_pkey').doNothing())
        .returning('key')
        .executeTakeFirst();
      return row !== undefined;
    },

    async find(id) {
      const row = await where(id)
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

    complete: (id, statusCode, responseBody) => completeKey(db, id, statusCode, responseBody),

    async forget(id) {
      await db
        .deleteFrom('platform.idempotency_keys')
        .where('scope', '=', id.scope)
        .where('actor_id', '=', id.actorId)
        .where('key', '=', id.key)
        .execute();
    },
  };
}
