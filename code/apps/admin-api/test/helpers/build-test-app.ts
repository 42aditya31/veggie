import { type Database } from '@vp/database';
import { createDummyDb } from '@vp/database/testing';
import { createLogger, loadEnv } from '@vp/server-core';

import { buildApp } from '@/app';
import { EnvSchema } from '@/config/env';

export const testEnvSource = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://vp_admin_app:test@localhost:5432/veggiepoint',
  SESSION_PEPPER: Buffer.alloc(32, 1).toString('base64'),
  FILES_DIR: './.files-test',
  RELEASE: 'admin-api@test',
  PUBLIC_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
};

/** An app wired to a database stub. Pass `db` to use a real or failing database instead. */
export function buildTestApp(db: Database = createDummyDb()) {
  const env = loadEnv(EnvSchema, testEnvSource);
  return buildApp({ env, db, logger: createLogger({ name: 'admin-api', level: 'silent' }) });
}
