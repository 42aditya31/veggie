import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { RATE_LIMITS } from '@/config/constants';
import { rateLimited } from '@/shared/errors';

/** Who a request counts against: the session, else the device, else the IP (06 §F.1). */
export const rateKey = (req: FastifyRequest): string =>
  req.actor
    ? `session:${String(req.actor.sessionId)}`
    : req.device
      ? `device:${String(req.device.deviceId)}`
      : `ip:${req.ip}`;

/**
 * Request limits (06 §F.1), in memory (one instance): 600 a minute per device overall; routes
 * set stricter buckets in `config.rateLimit` (pairing per IP, sign-in per device, lookup per
 * session). Runs after the auth hook, so it can key on the device or session.
 */
export async function registerRateLimit(api: FastifyInstance): Promise<void> {
  await api.register(rateLimit, {
    ...RATE_LIMITS.global,
    hook: 'onRequest',
    keyGenerator: rateKey,
    errorResponseBuilder: () => rateLimited(),
  });
}

/** Route `config.rateLimit` for the named buckets. */
export const rateLimitBucket = (bucket: 'pairing' | 'signIn' | 'lookup') => ({
  ...RATE_LIMITS[bucket],
  keyGenerator: (req: FastifyRequest) => `${bucket}:${rateKey(req)}`,
});
