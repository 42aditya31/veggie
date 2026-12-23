import fastifyCookie from '@fastify/cookie';
import { checkConnection } from '@vp/database';
import { POS_API_PREFIX } from '@vp/pos-contracts';
import {
  registerErrorHandling,
  registerHealthRoutes,
  registerPlatformKey,
  registerRequestId,
  requestIdOptions,
} from '@vp/server-core';
import Fastify, { type FastifyBaseLogger, LogController } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';

import type { Container } from './container';
import { registerAuth } from './plugins/auth';
import { registerClientHeader } from './plugins/client-header';
import { registerPosIdempotency } from './plugins/idempotency';
import { registerRateLimit } from './plugins/rate-limit';
import { registerRequestLog } from './plugins/request-log';
import { checkListening, registerSse } from './plugins/sse';
import { registerRoutes } from './routes';
import { mapPgError } from './shared/pg-error-map';

/** Builds the Fastify instance (06 §B.2–B.3). main.ts listens; tests use app.inject(). */
export async function buildApp(c: Container) {
  const baseLogger: FastifyBaseLogger = c.logger;
  const base = Fastify({
    loggerInstance: baseLogger,
    ...requestIdOptions,
    // One hop: the address nginx adds is the client's; ones the client sends are not.
    trustProxy: (_address: string, hop: number) => hop === 0,
    bodyLimit: 64 * 1024, // 13 §3
    // Fastify's own lines per request are off: registerRequestLog writes one without the URL.
    logController: new LogController({ disableRequestLogging: true }),
  });

  base.setValidatorCompiler(validatorCompiler);
  base.setSerializerCompiler(serializerCompiler);

  // First, so every encapsulated context inherits the error envelope.
  registerErrorHandling(base, {
    mapError: mapPgError, // SQLSTATE → AppError (06 §B.6)
    actorOf: (req) => (req.actor ? { id: req.actor.cashierId, role: req.actor.role } : null),
  });
  registerRequestId(base);
  registerRequestLog(base);
  // Origin lock: only requests that came through nginx carry the key (spec 17 §3). Off when empty.
  registerPlatformKey(base, { keys: c.env.PLATFORM_KEYS });
  registerSse(base, c.events, c.logger);
  registerHealthRoutes(base, {
    release: c.env.RELEASE,
    checks: {
      database: () => checkConnection(c.db),
      events: () => checkListening(c.events.listener),
    },
  });

  const app = base.withTypeProvider<ZodTypeProvider>();
  await app.register(
    async (api) => {
      await api.register(fastifyCookie); // cookies (opaque tokens, not signed)
      registerClientHeader(api); // X-VP-Client on mutations (06 §B.2, §F.1)
      registerAuth(api, { validator: c.validator, hashToken: c.hashToken }); // device + session
      await registerRateLimit(api); // after auth: keys on the device or session (06 §F.1)
      registerPosIdempotency(api, c.db); // Idempotency-Key on #14–#16 (06 §D.4)
      api.addHook('onSend', (_req, reply, payload, done) => {
        // Never cached (13 §3) unless the route says otherwise (the catalogue).
        if (!reply.hasHeader('cache-control')) void reply.header('cache-control', 'no-store');
        done(null, payload);
      });
      await registerRoutes(api, c);
    },
    { prefix: POS_API_PREFIX },
  );
  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
