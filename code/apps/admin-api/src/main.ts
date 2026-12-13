import { MigrationsPendingError } from '@vp/database';
import { EnvValidationError, initGlitchTip, loadEnv, requirePlatformKeys } from '@vp/server-core';

import { buildApp } from './app';
import { EnvSchema } from './config/env';
import { createContainer } from './container';
import { shutDown } from './shutdown';
import { logStartup, requireCurrentDatabase, requireFilesDir, StartupError } from './startup';

async function main(): Promise<void> {
  const env = loadEnv(EnvSchema);
  requirePlatformKeys(env); // production refuses to start without the nginx key (spec 17 §3)
  initGlitchTip({
    dsn: env.GLITCHTIP_DSN,
    release: env.RELEASE,
    environment: env.NODE_ENV,
    serverName: 'vp-admin-api',
  });

  const container = createContainer(env);
  const { logger, jobs, db } = container;
  logStartup(container);
  await requireFilesDir(env);
  await requireCurrentDatabase(container);
  const app = await buildApp(container);

  const stop = (signal: NodeJS.Signals) => {
    logger.info({ signal }, 'shutting down');
    void shutDown({ app, jobs, db, logger }).then((code) => process.exit(code));
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  await app.listen({ host: env.HOST, port: env.PORT });
  jobs.start(); // 04 §B.8
}

/** What to fix is in these messages; a stack trace would only hide it. */
const EXPECTED = [EnvValidationError, MigrationsPendingError, StartupError];

main().catch((err: unknown) => {
  const expected = EXPECTED.some((type) => err instanceof type);
  const text =
    err instanceof Error ? (expected ? err.message : (err.stack ?? err.message)) : String(err);
  process.stderr.write(`${text}\n`);
  process.exit(1);
});
