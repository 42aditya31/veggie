import type { FastifyInstance } from 'fastify';

import { SLOW_REQUEST_MS } from '@/config/constants';

/**
 * One log line per request (04 §F.6): method, route pattern, status, duration, actor id and role;
 * the request id comes with Fastify's per-request logger (`reqId`). The pattern stands in for the
 * URL, which can carry ids and, in a query, a mobile number (§E.11). Rate-limit hits (429),
 * BUSY_RETRY (503) and slow requests log at warn. app.ts switches off Fastify's own two lines.
 */
export function registerRequestLog(app: FastifyInstance, slowMs = SLOW_REQUEST_MS): void {
  app.addHook('onResponse', (req, reply, done) => {
    const status = reply.statusCode;
    const line = {
      method: req.method,
      route: req.routeOptions.url ?? null,
      status,
      ms: Math.round(reply.elapsedTime * 10) / 10,
      // Health routes sit outside the API scope, where no session plugin sets an actor.
      actorId: req.actor?.userId ?? null,
      role: req.actor?.role ?? null,
    };
    if (status === 429 || status === 503 || reply.elapsedTime > slowMs) {
      req.log.warn(line, 'request');
    } else {
      req.log.info(line, 'request');
    }
    done();
  });
}
