import { createDb } from '@vp/database';
import { createLogger, EnvValidationError, initGlitchTip, loadEnv } from '@vp/server-core';

import { buildApp } from './app';
import { EnvSchema } from './config/env';

async function main(): Promise<void> {
  const env = loadEnv(EnvSchema);
  const logger = createLogger({ name: 'pos-api', level: env.LOG_LEVEL });
  initGlitchTip({
    dsn: env.GLITCHTIP_DSN,
    release: env.RELEASE,
    environment: env.NODE_ENV,
    serverName: 'vp-pos-api',
  });

  const db = createDb({ connectionString: env.DATABASE_URL, applicationName: 'vp-pos-api' });
  const app = await buildApp({ env, logger, db });

  // 06 §B.3 shutdown order; SSE streams, jobs and the LISTEN client join this as they land.
  const shutdown = (signal: NodeJS.Signals) => {
    logger.info({ signal }, 'shutting down');
    void app
      .close()
      .then(() => db.destroy())
      .finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  await app.listen({ host: env.HOST, port: env.PORT });
}

main().catch((err: unknown) => {
  process.stderr.write(
    `${err instanceof EnvValidationError ? err.message : err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
  );
  process.exit(1);
});
