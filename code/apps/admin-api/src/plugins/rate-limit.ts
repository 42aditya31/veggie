import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';

import { RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import { rateLimited } from '@/shared/errors';

/**
 * Request limits (04 §E.8), in memory (one instance). The default is 300 a minute per signed-in
 * user, or per IP without a session; routes set stricter limits in `config.rateLimit`. The check
 * is a route-level onRequest hook, so it runs after the scope's session lookup (it can key on the
 * user) and before RBAC, validation and the handler: refused requests count too, and a sign-in
 * flood is stopped before any Argon2 work (02 §8). Health routes sit outside this scope.
 */
export async function registerRateLimit(api: FastifyInstance): Promise<void> {
  await api.register(rateLimit, {
    max: RATE_LIMIT_PER_MINUTE,
    timeWindow: 60_000,
    hook: 'onRequest',
    keyGenerator: (req) => (req.actor ? `user:${req.actor.userId}` : `ip:${req.ip}`),
    errorResponseBuilder: () => rateLimited(),
  });
}
