import fastifyCookie from '@fastify/cookie';
import { ADMIN_API_PREFIX } from '@vp/admin-contracts';
import { checkConnection, checkMigrations } from '@vp/database';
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
import { registerSessionAuth } from './plugins/auth';
import { registerCsrf } from './plugins/csrf';
import { registerAdminIdempotency } from './plugins/idempotency';
import { registerIfMatch } from './plugins/if-match';
import { registerRateLimit } from './plugins/rate-limit';
import { registerRbac } from './plugins/rbac';
import { registerRequestLog } from './plugins/request-log';
import { checkListening, registerSse } from './plugins/sse';
import { registerRoutes } from './routes';
import { mapPgError } from './shared/pg-error-map';

/** Builds the Fastify instance (04 §B.2). main.ts listens; tests use app.inject(). */
export async function buildApp(c: Container) {
  const baseLogger: FastifyBaseLogger = c.logger;
  const base = Fastify({
    loggerInstance: baseLogger,
    ...requestIdOptions,
    // One hop: the address nginx adds is the client's; ones the client sends are not (review F-08).
    trustProxy: (_address: string, hop: number) => hop === 0,
    bodyLimit: 64 * 1024, // 13 §3; the multipart route overrides it
    // Fastify's own two lines per request are off: registerRequestLog writes one (04 §F.6).
    logController: new LogController({ disableRequestLogging: true }),
  });

  base.setValidatorCompiler(validatorCompiler);
  base.setSerializerCompiler(serializerCompiler);

  // First, so every encapsulated context inherits the error envelope.
  registerErrorHandling(base, {
    mapError: mapPgError, // SQLSTATE + constraint → AppError (B.6)
    // Health routes sit outside the API scope, where no session plugin sets an actor.
    actorOf: (req) => (req.actor ? { id: req.actor.userId, role: req.actor.role } : null),
  });
  registerRequestId(base);
  registerRequestLog(base); // 04 §F.6, every route including health
  // Origin lock: only requests that came through nginx carry the key (spec 17 §3). Off when empty.
  registerPlatformKey(base, { keys: c.env.PLATFORM_KEYS });
  registerSse(base, c.events); // event hub timers and LISTEN start on ready, stop on close
  registerHealthRoutes(base, {
    release: c.env.RELEASE,
    checks: {
      database: () => checkConnection(c.db),
      migrations: () => checkMigrations(c.db),
      events: () => checkListening(c.events.listener),
    },
  });

  // Routes get Zod-typed request/reply; the infrastructure above is provider-agnostic.
  const app = base.withTypeProvider<ZodTypeProvider>();
  await app.register(
    async (api) => {
      await api.register(fastifyCookie); // 1. cookie parsing (the token is opaque, not signed)
      registerCsrf(api, c.env.PUBLIC_ORIGIN); // 2. X-VP-Client + Origin on mutations (04 §E.4)
      registerSessionAuth(api, c.auth); // 3. vp_admin_sid → req.actor (04 §E.2)
      await registerRateLimit(api); // 4. per user / IP, per route, before RBAC (04 §E.8)
      registerRbac(api); // 5. config.permission → 401 / 403 before validation (04 §E.5)
      registerIfMatch(api); // 6. config.ifMatch → req.ifMatchVersion (04 §C.0.1)
      registerAdminIdempotency(api, c.db); // 7. config.idempotency → replay / store (13 §6)
      api.addHook('onSend', (_req, reply, payload, done) => {
        // Authenticated responses are never cached (04 §C.0.1) unless a route says otherwise.
        if (!reply.hasHeader('cache-control')) void reply.header('cache-control', 'no-store');
        done(null, payload);
      });
      registerRoutes(api, c); // 8. feature modules
    },
    { prefix: ADMIN_API_PREFIX },
  );
  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
