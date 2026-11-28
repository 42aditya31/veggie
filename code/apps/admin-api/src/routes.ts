import { ADMIN_API_PREFIX } from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';

export { ADMIN_API_PREFIX };

/**
 * Everything under /api/admin/v1. Feature modules (src/modules/<module>/) register here,
 * after the CSRF, auth, RBAC, If-Match and idempotency plugins, in the order fixed by 04 §B.2.
 */
export function apiRoutes(
  _api: FastifyInstance,
  _opts: unknown,
  done: (err?: Error) => void,
): void {
  done();
}
