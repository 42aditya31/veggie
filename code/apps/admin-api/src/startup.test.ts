import { randomUUID } from 'node:crypto';
import { chmod, mkdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { MigrationsPendingError } from '@vp/database';
import { createDummyDb, createUnreachableDb } from '@vp/database/testing';
import { loadEnv } from '@vp/server-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { testEnvSource } from '../test/helpers/build-test-app';
import { captureLogs } from '../test/helpers/log-capture';
import { EnvSchema } from './config/env';
import { logStartup, requireCurrentDatabase, requireFilesDir, StartupError } from './startup';

describe('requireCurrentDatabase (04 §G)', () => {
  it('refuses to start on a database without the newest migration', async () => {
    const { logger } = captureLogs();

    // The stub answers with no rows: the migration is not listed.
    await expect(requireCurrentDatabase({ db: createDummyDb(), logger })).rejects.toThrow(
      MigrationsPendingError,
    );
  });

  it('starts while the database cannot be reached, with a warning (/readyz stays red)', async () => {
    const db = createUnreachableDb();
    const logs = captureLogs();

    await requireCurrentDatabase({ db, logger: logs.logger });

    expect(logs.entries()).toMatchObject([
      { level: 40, msg: 'database not reachable at startup; not ready until it answers' },
    ]);
    await db.destroy();
  });
});

describe('requireFilesDir (04 §B.7)', () => {
  let dir: string;

  beforeEach(() => {
    dir = path.join(tmpdir(), `vp-files-${randomUUID()}`);
  });

  afterEach(async () => {
    await chmod(dir, 0o700).catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  });

  it('makes the folder in development', async () => {
    await requireFilesDir({ NODE_ENV: 'development', FILES_DIR: dir });

    expect((await stat(dir)).isDirectory()).toBe(true);
  });

  it('needs the folder to exist in production, so a forgotten volume is noticed', async () => {
    await expect(requireFilesDir({ NODE_ENV: 'production', FILES_DIR: dir })).rejects.toThrow(
      new StartupError(`FILES_DIR ${dir} does not exist.`),
    );
    await expect(stat(dir)).rejects.toThrow();
  });

  // chmod does not take away write access on Windows (review F-24).
  it.skipIf(process.platform === 'win32')('needs to be able to write there', async () => {
    await mkdir(dir);
    await chmod(dir, 0o500);

    await expect(requireFilesDir({ NODE_ENV: 'production', FILES_DIR: dir })).rejects.toThrow(
      new StartupError(`FILES_DIR ${dir} is not writable.`),
    );
  });
});

describe('logStartup (04 §F.6)', () => {
  it('sums up the settings without a secret', () => {
    const env = loadEnv(EnvSchema, { ...testEnvSource, GLITCHTIP_DSN: 'https://key@gt.test/1' });
    const logs = captureLogs();

    logStartup({ env, logger: logs.logger });

    expect(logs.entries()).toMatchObject([
      {
        level: 30,
        msg: 'starting',
        release: 'admin-api@test',
        environment: 'test',
        port: 4001,
        publicOrigin: 'http://localhost:5173',
        errorReports: true,
      },
    ]);
    for (const secret of [env.SESSION_PEPPER, env.DATABASE_URL, 'vp_admin_app:test', 'key@gt']) {
      expect(logs.text()).not.toContain(secret);
    }
  });
});
