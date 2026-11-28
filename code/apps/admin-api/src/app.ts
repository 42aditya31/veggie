import { checkConnection, type Database } from '@vp/database';
import {
  type Logger,
  registerErrorHandling,
  registerHealthRoutes,
  registerRequestId,
  requestIdOptions,
} from '@vp/server-core';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';

import type { Env } from './config/env';
import { ADMIN_API_PREFIX, apiRoutes } from './routes';

export interface AppDeps {
  env: Env;
  logger: Logger;
  db: Database;
}

/** Builds the Fastify instance (04 §B.2). main.ts listens; tests use app.inject(). */
export async function buildApp({ env, logger, db }: AppDeps) {
  const baseLogger: FastifyBaseLogger = logger;
  const base = Fastify({
    loggerInstance: baseLogger,
    ...requestIdOptions,
    trustProxy: true, // only nginx can reach the container (04 §B.2)
    bodyLimit: 64 * 1024, // 13 §3; the multipart route overrides it
  });

  base.setValidatorCompiler(validatorCompiler);
  base.setSerializerCompiler(serializerCompiler);

  // First, so every encapsulated context inherits the error envelope.
  registerErrorHandling(base);
  registerRequestId(base);
  registerHealthRoutes(base, {
    release: env.RELEASE,
    checks: { database: () => checkConnection(db) },
  });

  // Routes get Zod-typed request/reply; the infrastructure above is provider-agnostic.
  const app = base.withTypeProvider<ZodTypeProvider>();
  await app.register(apiRoutes, { prefix: ADMIN_API_PREFIX });
  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
