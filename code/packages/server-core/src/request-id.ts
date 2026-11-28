import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

import type { FastifyInstance } from 'fastify';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Fastify constructor options: the request id is the caller's `X-Request-Id` when it is a UUID,
 * otherwise a new UUID v4. Rejecting arbitrary strings keeps ids safe to log and search.
 */
export const requestIdOptions = {
  requestIdHeader: false as const,
  genReqId: (req: IncomingMessage): string => {
    const incoming = req.headers['x-request-id'];
    return typeof incoming === 'string' && UUID.test(incoming) ? incoming : randomUUID();
  },
};

/** Echoes the id on every response (02 §8.2: shown in error toasts and attached to GlitchTip). */
export function registerRequestId(app: FastifyInstance): void {
  app.addHook('onSend', async (req, reply) => {
    void reply.header('x-request-id', req.id);
  });
}
