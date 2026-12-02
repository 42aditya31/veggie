import { streamEvents } from '@vp/admin-contracts';

import { SESSION_COOKIE, SSE_CONNECT_RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import type { AuthService } from '@/modules/auth/auth.service';
import type { AdminEventHub } from '@/plugins/sse';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

/** `Last-Event-ID` from the header, else `?lastEventId=`; anything else starts fresh. */
function lastEventIdOf(header: string | string[] | undefined, query: string | undefined) {
  const value = typeof header === 'string' ? header.trim() : query;
  return value !== undefined && /^\d{1,16}$/.test(value) ? Number(value) : null;
}

/**
 * The live event stream #91 (04 §B.9, 13 §7) for any signed-in user. The response is taken over
 * from Fastify and stays open; the hub writes to it until the client leaves, the session ends or
 * the server stops.
 */
export function registerEventsRoutes(
  app: ApiInstance,
  hub: AdminEventHub,
  auth: AuthService,
): void {
  app.get(
    routePath(streamEvents),
    {
      schema: { querystring: streamEvents.request.query },
      config: {
        permission: streamEvents.auth,
        rateLimit: { max: SSE_CONNECT_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    async (req, reply) => {
      const actor = requireActor(req.actor);
      const token = req.cookies[SESSION_COOKIE] ?? '';
      const lastEventId = lastEventIdOf(req.headers['last-event-id'], req.query.lastEventId);
      reply.hijack();
      const res = reply.raw;
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        'x-accel-buffering': 'no',
        'x-request-id': req.id,
      });
      res.flushHeaders(); // now, not with the first event: the browser knows the stream is open
      try {
        const remove = await hub.connect({
          userId: actor.userId,
          lastEventId,
          write: (chunk) => {
            if (res.destroyed || res.writableEnded) return false;
            res.write(chunk);
            return true;
          },
          end: () => {
            res.end();
          },
          isValid: () => auth.isSessionLive(token),
        });
        if (res.destroyed) remove();
        else res.on('close', remove);
      } catch (error) {
        req.log.error({ err: error }, 'event stream could not start');
        res.end();
      }
    },
  );
}
