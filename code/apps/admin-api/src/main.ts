import { EnvValidationError, initGlitchTip, loadEnv } from '@vp/server-core';

import { buildApp } from './app';
import { EnvSchema } from './config/env';
import { createContainer } from './container';

async function main(): Promise<void> {
  const env = loadEnv(EnvSchema);
  initGlitchTip({
    dsn: env.GLITCHTIP_DSN,
    release: env.RELEASE,
    environment: env.NODE_ENV,
    serverName: 'vp-admin-api',
  });

  const container = createContainer(env);
  const app = await buildApp(container);

  const shutdown = (signal: NodeJS.Signals) => {
    container.logger.info({ signal }, 'shutting down');
    // Jobs first (running ones finish), then open requests and streams, then the pool.
    void container.jobs
      .stop()
      .then(() => app.close())
      .then(() => container.db.destroy())
      .finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  await app.listen({ host: env.HOST, port: env.PORT });
  container.jobs.start(); // 04 §B.8
}

main().catch((err: unknown) => {
  process.stderr.write(
    `${err instanceof EnvValidationError ? err.message : err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
  );
  process.exit(1);
});
