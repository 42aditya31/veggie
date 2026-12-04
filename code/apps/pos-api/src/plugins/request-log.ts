import type { FastifyInstance } from 'fastify';

import { SLOW_REQUEST_MS } from '@/config/constants';

/**
 * One log line per request: method, route pattern (never the URL, whose query can carry mobile
 * digits, 06 §F.4), status, duration and the actor as ids only (cashier, terminal, device).
 * 429, 503 and slow requests log at warn.
 */
export function registerRequestLog(app: FastifyInstance): void {
  app.addHook('onResponse', (req, reply, done) => {
    const status = reply.statusCode;
    const line = {
      method: req.method,
      route: req.routeOptions.url ?? null,
      status,
      ms: Math.round(reply.elapsedTime * 10) / 10,
      cashierId: req.actor?.cashierId ?? null,
      terminalCode: req.device?.terminalCode ?? null,
      deviceId: req.device?.deviceId ?? null,
    };
    if (status === 429 || status === 503 || reply.elapsedTime > SLOW_REQUEST_MS) {
      req.log.warn(line, 'request');
    } else {
      req.log.info(line, 'request');
    }
    done();
  });
}
