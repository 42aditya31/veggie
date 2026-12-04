import { POS_API_PREFIX } from '@vp/pos-contracts';
import type { FastifyInstance } from 'fastify';

export { POS_API_PREFIX };

/**
 * Everything under /api/pos/v1. Feature modules (src/modules/<module>/) register here, after
 * the client-header, device-auth, session-auth, rate-limit and idempotency plugins, in the
 * order fixed by 06 §B.2.
 */
export function apiRoutes(
  _api: FastifyInstance,
  _opts: unknown,
  done: (err?: Error) => void,
): void {
  done();
}
