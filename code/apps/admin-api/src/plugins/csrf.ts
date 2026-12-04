import type { FastifyInstance } from 'fastify';

import { forbidden } from '@/shared/errors';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF guard (04 §E.4), on top of the SameSite=Strict cookie: every mutating request must carry
 * `X-VP-Client: admin-web@…`, and an `Origin` header, when present, must be the Admin origin.
 * Runs before the session lookup, so a cross-site post costs no database work.
 */
export function registerCsrf(api: FastifyInstance, publicOrigin: string): void {
  const allowedOrigin = new URL(publicOrigin).origin;
  api.addHook('onRequest', (req, _reply, done) => {
    if (!MUTATING.has(req.method)) {
      done();
      return;
    }
    const client = req.headers['x-vp-client'];
    const origin = req.headers.origin;
    const allowed =
      typeof client === 'string' &&
      client.startsWith('admin-web@') &&
      (origin === undefined || origin === allowedOrigin);
    done(allowed ? undefined : forbidden());
  });
}
