import type { FastifyInstance } from 'fastify';

import { forbidden } from '@/shared/errors';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF defence on top of SameSite=Strict (06 §B.2 step 4, §F.1): every mutating request sends
 * `X-VP-Client: pos-web@<version>`. GETs (and the SSE stream, which cannot set headers) are exempt.
 */
export function registerClientHeader(api: FastifyInstance): void {
  api.addHook('onRequest', (req, _reply, done) => {
    if (!MUTATING.has(req.method)) {
      done();
      return;
    }
    const client = req.headers['x-vp-client'];
    done(typeof client === 'string' && client.startsWith('pos-web@') ? undefined : forbidden());
  });
}
