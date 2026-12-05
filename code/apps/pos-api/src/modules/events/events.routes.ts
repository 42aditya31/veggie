import { eventStream } from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

import { SSE_MAX_STREAMS } from '@/config/constants';
import type { SessionValidator } from '@/modules/session/session-validator';
import { deviceCookie, requireDevice } from '@/plugins/auth';
import type { PosEventHub } from '@/plugins/sse';
import { busyRetry } from '@/shared/errors';
import { routePath } from '@/shared/route-path';
import type { TokenHasher } from '@/shared/tokens';

/** `Last-Event-ID` from the header, else `?lastEventId=`; anything else starts fresh. */
function lastEventIdOf(header: string | string[] | undefined, query: number | undefined) {
  if (typeof header === 'string' && /^\d{1,16}$/.test(header.trim())) return Number(header.trim());
  return query ?? null;
}

/** `session.ended` goes only to streams of the terminal it is about (06 §B.10). */
export function isForOtherTerminal(chunk: string, terminalCode: string): boolean {
  if (!chunk.includes('\nevent: session.ended\n')) return false;
  const data = /\ndata: (.*)\n/.exec(chunk)?.[1];
  if (data === undefined) return true;
  try {
    const parsed: unknown = JSON.parse(data);
    const payload =
      parsed !== null && typeof parsed === 'object' && 'payload' in parsed ? parsed.payload : null;
    const code =
      payload !== null && typeof payload === 'object' && 'terminalCode' in payload
        ? payload.terminalCode
        : null;
    return code !== terminalCode;
  } catch {
    return true;
  }
}

/** #17 (06 §B.10): device auth, so the sign-in screen gets live changes too. */
export const eventsRoutes =
  (deps: {
    hub: PosEventHub;
    validator: SessionValidator;
    hashToken: TokenHasher;
  }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.get(
      routePath(eventStream),
      { schema: { querystring: eventStream.request.query }, config: { auth: 'device' } },
      async (req, reply) => {
        const device = requireDevice(req);
        if (deps.hub.size >= SSE_MAX_STREAMS) throw busyRetry();
        const deviceHash = deps.hashToken(deviceCookie(req) ?? '');
        const lastEventId = lastEventIdOf(req.headers['last-event-id'], req.query.lastEventId);
        reply.hijack();
        const res = reply.raw;
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          'x-accel-buffering': 'no',
          connection: 'keep-alive',
          'x-request-id': req.id,
        });
        res.flushHeaders();
        try {
          const remove = await deps.hub.connect({
            userId: device.deviceId,
            lastEventId,
            write: (chunk) => {
              if (res.destroyed || res.writableEnded) return false;
              if (isForOtherTerminal(chunk, device.terminalCode)) return true;
              res.write(chunk);
              return true;
            },
            end: () => {
              res.end();
            },
            // An unpaired device's stream closes; its reconnect gets 401 DEVICE_NOT_PAIRED.
            isValid: async () => (await deps.validator.resolveDevice(deviceHash)) !== null,
          });
          if (res.destroyed) remove();
          else res.on('close', remove);
        } catch (error) {
          req.log.error({ err: error }, 'event stream could not start');
          res.end();
        }
      },
    );
    done();
  };
