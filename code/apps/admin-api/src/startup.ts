import { constants } from 'node:fs';
import { access, mkdir, stat } from 'node:fs/promises';

import { checkMigrations, type Database, MigrationsPendingError } from '@vp/database';
import type { Logger } from '@vp/server-core';

import type { Env } from './config/env';

/** The server cannot start; the message says what to fix. */
export class StartupError extends Error {
  override readonly name = 'StartupError';
}

/** One line with the settings in use, never a secret (04 §F.6). */
export function logStartup(d: { env: Env; logger: Logger }): void {
  const { env } = d;
  d.logger.info(
    {
      release: env.RELEASE,
      environment: env.NODE_ENV,
      host: env.HOST,
      port: env.PORT,
      publicOrigin: env.PUBLIC_ORIGIN,
      filesDir: env.FILES_DIR,
      logLevel: env.LOG_LEVEL,
      errorReports: env.GLITCHTIP_DSN !== '',
    },
    'starting',
  );
}

/**
 * The folder for bill photos must exist and be writable (04 §B.7). In development it is made when
 * missing; in production it is a mounted volume, and making it would hide a forgotten mount.
 */
export async function requireFilesDir(env: Pick<Env, 'NODE_ENV' | 'FILES_DIR'>): Promise<void> {
  const dir = env.FILES_DIR;
  if (env.NODE_ENV !== 'production') await mkdir(dir, { recursive: true });
  const found = await stat(dir).catch(() => null);
  if (!found?.isDirectory()) throw new StartupError(`FILES_DIR ${dir} does not exist.`);
  await access(dir, constants.W_OK).catch(() => {
    throw new StartupError(`FILES_DIR ${dir} is not writable.`);
  });
}

/**
 * The server never runs on a database older than its code (04 §G): without the newest migration
 * it refuses to start. A database that cannot be reached is only a warning, so the server comes up
 * with it later; until then `/readyz` (which checks the same) says not ready.
 */
export async function requireCurrentDatabase(d: { db: Database; logger: Logger }): Promise<void> {
  try {
    await checkMigrations(d.db);
  } catch (error) {
    if (error instanceof MigrationsPendingError) throw error;
    d.logger.warn({ err: error }, 'database not reachable at startup; not ready until it answers');
  }
}
