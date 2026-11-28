import type { FastifyInstance } from 'fastify';

export type ReadinessCheck = () => Promise<void>;

export interface HealthOptions {
  release: string;
  /** Named readiness checks, e.g. { database: () => checkConnection(db) }. All must pass. */
  checks: Record<string, ReadinessCheck>;
}

/**
 * GET /healthz (liveness, no DB) and GET /readyz (all checks pass), at the process root, outside
 * the API prefix, without auth. nginx does not proxy them (04 §C.17, 06 §G). They log at warn, so
 * container health probes do not flood the info log.
 */
export function registerHealthRoutes(
  app: FastifyInstance,
  { release, checks }: HealthOptions,
): void {
  // At least `warn`, but never more verbose than the configured LOG_LEVEL.
  const order = ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'] as const;
  const current = order.find((l) => l === app.log.level) ?? 'info';
  const logLevel = order.indexOf(current) > order.indexOf('warn') ? current : 'warn';

  app.get('/healthz', { logLevel }, () => ({ status: 'ok' as const, release }));

  app.get('/readyz', { logLevel }, async (req, reply) => {
    for (const [name, check] of Object.entries(checks)) {
      try {
        await check();
      } catch (err) {
        req.log.warn({ err, check: name }, 'readiness check failed');
        return reply.status(503).send({ status: 'not_ready' as const, reason: name });
      }
    }
    return { status: 'ready' as const };
  });
}
