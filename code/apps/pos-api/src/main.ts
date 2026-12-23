import { EnvValidationError, initGlitchTip, loadEnv, requirePlatformKeys } from '@vp/server-core';

import { buildApp } from './app';
import { EnvSchema } from './config/env';
import { createContainer } from './container';

async function main(): Promise<void> {
  const env = loadEnv(EnvSchema);
  requirePlatformKeys(env); // production refuses to start without the nginx key (spec 17 §3)
  initGlitchTip({
    dsn: env.GLITCHTIP_DSN,
    release: env.RELEASE,
    environment: env.NODE_ENV,
    serverName: 'vp-pos-api',
  });

  const c = createContainer(env);
  const { logger, db, jobs } = c;
  const app = await buildApp(c);

  // 06 §B.3 shutdown order: stop accepting → close streams (preClose) → stop jobs → UNLISTEN →
  // drain the pool.
  const stop = (signal: NodeJS.Signals) => {
    logger.info({ signal }, 'shutting down');
    const timer = setTimeout(() => process.exit(1), 10_000);
    timer.unref();
    void app
      .close()
      .then(() => jobs.stop())
      .then(() => db.destroy())
      .then(() => process.exit(0))
      .catch((error: unknown) => {
        logger.error({ err: error }, 'shutdown failed');
        process.exit(1);
      });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  await app.listen({ host: env.HOST, port: env.PORT });
  jobs.start(); // 06 §B.12
  logger.info({ port: env.PORT, release: env.RELEASE }, 'pos-api started');
}

/** What to fix is in these messages; a stack trace would only hide it. */
const EXPECTED = [EnvValidationError];

main().catch((err: unknown) => {
  const expected = EXPECTED.some((type) => err instanceof type);
  const text =
    err instanceof Error ? (expected ? err.message : (err.stack ?? err.message)) : String(err);
  process.stderr.write(`${text}\n`);
  process.exit(1);
});
