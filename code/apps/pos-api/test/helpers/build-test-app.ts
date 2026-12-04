import { type Database } from '@vp/database';
import { createDummyDb } from '@vp/database/testing';
import { createLogger, loadEnv } from '@vp/server-core';

import { buildApp } from '@/app';
import { EnvSchema } from '@/config/env';
import { type ContainerOverrides, createContainer } from '@/container';

export const testEnvSource = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://vp_pos_app:test@localhost:5432/veggiepoint',
  SESSION_PEPPER: Buffer.alloc(32, 2).toString('base64'),
  RELEASE: 'pos-api@test',
  PUBLIC_ORIGIN: 'http://localhost:5174',
  LOG_LEVEL: 'silent',
};

export const testEnv = () => loadEnv(EnvSchema, testEnvSource);

/** The app with the production wiring, no LISTEN connection, on a stub database by default. */
export function buildTestApp(db: Database = createDummyDb(), overrides: ContainerOverrides = {}) {
  const container = createContainer(testEnv(), {
    db,
    logger: createLogger({ name: 'pos-api', level: 'silent' }),
    listen: false,
    ...overrides,
  });
  return buildApp(container);
}
