import { createHash, timingSafeEqual } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { EnvValidationError } from './env';
import { appError } from './errors';

/**
 * The header nginx adds to every request it passes to an API (spec 17 §3). The browser never
 * sees the key: nginx sets the header itself and overwrites any value a client sent.
 */
export const PLATFORM_KEY_HEADER = 'x-vp-platform-key';

/** Process-root routes that container health checks call directly, never through nginx. */
const OPEN_PATHS = new Set(['/healthz', '/readyz']);

/**
 * Stops a production start without a platform key, with the same message style as `loadEnv`.
 * It is a separate check, not a schema rule, because the apps extend the shared schema.
 */
export function requirePlatformKeys(env: {
  NODE_ENV: string;
  PLATFORM_KEYS: readonly string[];
}): void {
  if (env.NODE_ENV === 'production' && env.PLATFORM_KEYS.length === 0) {
    throw new EnvValidationError([
      'PLATFORM_KEYS: is required in production (the key nginx adds to every API request)',
    ]);
  }
}

const digest = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

/**
 * Origin lock (spec 17 §3): every request except the health routes must carry one of `keys` in
 * `X-VP-Platform-Key`, or it is refused with 403 before any other work (no session lookup, no
 * body parsing). Both sides are hashed first, so `timingSafeEqual` compares equal lengths and
 * the time taken says nothing about the key. With no keys the check is off.
 */
export function registerPlatformKey(
  app: FastifyInstance,
  { keys }: { keys: readonly string[] },
): void {
  if (keys.length === 0) return;
  const expected = keys.map(digest);

  app.addHook('onRequest', (req, _reply, done) => {
    const path = req.url.split('?', 1)[0] ?? '';
    if (OPEN_PATHS.has(path)) {
      done();
      return;
    }
    const sent = req.headers[PLATFORM_KEY_HEADER];
    const given = typeof sent === 'string' ? digest(sent) : null;
    // Every key is compared, so a match on the first key takes as long as one on the second.
    let match = false;
    for (const key of expected) {
      if (given !== null && timingSafeEqual(given, key)) match = true;
    }
    done(match ? undefined : appError('FORBIDDEN', "You don't have access to this."));
  });
}
