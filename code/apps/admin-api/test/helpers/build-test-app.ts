import { type Database } from '@vp/database';
import { createDummyDb } from '@vp/database/testing';
import { createLogger, loadEnv, type Logger } from '@vp/server-core';

import { buildApp } from '@/app';
import { EnvSchema } from '@/config/env';
import { createContainer } from '@/container';
import type { Clock } from '@/shared/clock';

export const testEnvSource = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://vp_admin_app:test@localhost:5432/veggiepoint',
  SESSION_PEPPER: Buffer.alloc(32, 1).toString('base64'),
  FILES_DIR: './.files-test',
  RELEASE: 'admin-api@test',
  PUBLIC_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
};

export interface TestAppOptions {
  /** Defaults to a stub that answers every query with no rows. */
  db?: Database;
  clock?: Clock;
  /** Defaults to a silent logger. */
  logger?: Logger;
  /** Variables added to or changed in testEnvSource, e.g. OWNER_RECOVERY_KEY_HASH. */
  env?: Record<string, string>;
}

/** The services wired exactly as in production (createContainer), with test overrides. */
export function createTestContainer({
  db = createDummyDb(),
  clock,
  logger = createLogger({ name: 'admin-api', level: 'silent' }),
  env: extraEnv = {},
}: TestAppOptions = {}) {
  const env = loadEnv(EnvSchema, { ...testEnvSource, ...extraEnv });
  return createContainer(env, { db, logger, listen: false, ...(clock ? { clock } : {}) });
}

/** The app wired exactly as in production (createContainer + buildApp), with test overrides. */
export function buildTestApp(options: TestAppOptions = {}) {
  return buildApp(createTestContainer(options));
}
