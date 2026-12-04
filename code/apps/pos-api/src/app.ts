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
import { apiRoutes, POS_API_PREFIX } from './routes';

export interface AppDeps {
  env: Env;
  logger: Logger;
  db: Database;
}

/** Builds the Fastify instance (06 §B.2–B.3). main.ts listens; tests use app.inject(). */
export async function buildApp({ env, logger, db }: AppDeps) {
  const baseLogger: FastifyBaseLogger = logger;
  const base = Fastify({
    loggerInstance: baseLogger,
    ...requestIdOptions,
    trustProxy: 'loopback', // 06 §B.3
    bodyLimit: 64 * 1024, // 13 §3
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
  await app.register(apiRoutes, { prefix: POS_API_PREFIX });
  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
