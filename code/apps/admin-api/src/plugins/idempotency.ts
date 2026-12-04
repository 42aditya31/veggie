import type { Database } from '@vp/database';
import { registerIdempotency } from '@vp/server-core';
import type { FastifyInstance } from 'fastify';

import { IDEMPOTENCY_MESSAGES } from '@/shared/errors';
import { registerIdempotencyScope } from '@/shared/idempotency-scope';
import { createIdempotencyStore } from '@/shared/repositories/idempotency.repository';

/**
 * `Idempotency-Key` on the routes marked **Idem** (04 §B.2 step 9, 13 §6): the `@vp/server-core`
 * plugin bound to `platform.idempotency_keys`, keys kept per signed-in admin user.
 */
export function registerAdminIdempotency(api: FastifyInstance, db: Database): void {
  registerIdempotency(api, {
    store: createIdempotencyStore(db),
    actorId: (req) => req.actor?.userId ?? null,
    messages: IDEMPOTENCY_MESSAGES,
  });
  registerIdempotencyScope(api); // the answer is saved with the change (review F-04)
}
