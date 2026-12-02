// 04 §C.17 and §G: when the server says it is ready, when it refuses to start, and that it
// survives a database restart.
import { checkMigrations, createDb, LATEST_MIGRATION, MigrationsPendingError } from '@vp/database';
import { loadEnv } from '@vp/server-core';
import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '@/app';
import { EnvSchema } from '@/config/env';
import { createContainer } from '@/container';

import { testEnvSource } from '../helpers/build-test-app';
import { captureLogs } from '../helpers/log-capture';
import { openTestDb, TEST_DATABASE_URL, type TestDb } from '../helpers/test-db';

describe('GET /readyz with the real connections', () => {
  it('is ready with the database and its events, and not once the events connection is gone', async () => {
    const env = loadEnv(EnvSchema, { ...testEnvSource, DATABASE_URL: TEST_DATABASE_URL });
    const container = createContainer(env, { logger: captureLogs().logger });
    const app = await buildApp(container);
    try {
      expect((await app.inject('/readyz')).json()).toEqual({ status: 'ready' });

      await container.events.listener?.stop();

      const res = await app.inject('/readyz');
      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({ status: 'not_ready', reason: 'events' });
    } finally {
      await app.close();
      await container.db.destroy();
    }
  });
});

describe('the database connections', () => {
  it('a connection lost while idle is reported, and the next query opens a new one', async () => {
    const onConnectionLost = vi.fn();
    const db = createDb({
      connectionString: TEST_DATABASE_URL,
      applicationName: 'vp-admin-api-test-lost',
      onConnectionLost,
    });
    const tdb = await openTestDb();
    try {
      await sql`select 1`.execute(db); // its connection is idle in the pool now

      // What a restarting database does to every connection.
      await sql`select pg_terminate_backend(pid) from pg_stat_activity
        where application_name = 'vp-admin-api-test-lost'`.execute(tdb.db);

      await vi.waitFor(() => {
        expect(onConnectionLost).toHaveBeenCalledOnce();
      });
      await expect(sql`select 1`.execute(db)).resolves.toBeDefined();
    } finally {
      await tdb.rollback();
      await db.destroy();
    }
  });

  it('reports each query with its time, without the values in it', async () => {
    const queries: { sql: string; ms: number }[] = [];
    const db = createDb({
      connectionString: TEST_DATABASE_URL,
      applicationName: 'vp-admin-api-test',
      onQuery: (query) => queries.push(query),
    });
    try {
      await db
        .selectFrom('platform.admin_users')
        .select('id')
        .where('mobile', '=', '9820012345')
        .execute();
    } finally {
      await db.destroy();
    }

    expect(queries).toHaveLength(1);
    expect(queries[0]?.sql).toContain('"platform"."admin_users"');
    expect(JSON.stringify(queries)).not.toContain('9820012345');
    expect(queries[0]?.ms).toBeGreaterThanOrEqual(0);
  });
});

describe('the newest migration (04 §G)', () => {
  let tdb: TestDb;

  beforeEach(async () => {
    tdb = await openTestDb();
  });

  afterEach(async () => {
    await tdb.rollback();
  });

  it('is applied here, as the app role sees it', async () => {
    await expect(checkMigrations(tdb.db)).resolves.toBeUndefined();
  });

  it('names the missing migration and what to run', () => {
    const { message } = new MigrationsPendingError();
    expect(message).toContain(LATEST_MIGRATION);
    expect(message).toContain('pnpm db:migrate');
  });
});
