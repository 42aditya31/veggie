import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { createDb, type Database } from '@vp/database';
import pg from 'pg';

import { TEST_DATABASE_URL } from './test-db';

/** Two runs at once would share it; a leftover of a killed run is dropped by the next one. */
const NAME = 'vp_admin_api_scratch';
const DATABASE_PACKAGE = fileURLToPath(new URL('../../../../packages/database', import.meta.url));

/**
 * Creating a database needs the server's superuser. The default is the local Docker and CI
 * server's own (infra/docker-compose.dev.yml), never a production one: only localhost is accepted.
 */
const SUPERUSER_URL =
  process.env.ADMIN_API_TEST_SUPERUSER_URL ??
  'postgres://postgres:postgres@localhost:5432/postgres';

const onDatabase = (url: string, database: string, role?: string): string => {
  const target = new URL(url);
  target.pathname = `/${database}`;
  if (role !== undefined) target.searchParams.set('options', `-c role=${role}`);
  return target.toString();
};

async function asSuperuser(database: string, statements: readonly string[]): Promise<void> {
  const client = new pg.Client({
    connectionString: onDatabase(SUPERUSER_URL, database),
    connectionTimeoutMillis: 5_000,
  });
  await client.connect();
  try {
    for (const statement of statements) await client.query(statement);
  } finally {
    await client.end();
  }
}

/** Runs a @vp/database command (`migrate.ts latest`, `seed.ts required`) on the scratch database. */
async function databaseCommand(script: string, command: string): Promise<void> {
  await promisify(execFile)(process.execPath, ['--import', 'tsx', `src/cli/${script}`, command], {
    cwd: DATABASE_PACKAGE,
    env: {
      ...process.env,
      MIGRATION_DATABASE_URL: onDatabase(SUPERUSER_URL, NAME, 'vp_owner'),
    },
  });
}

export interface ScratchDb {
  /** As vp_admin_app, through a pool: requests run at the same time, as in production. */
  db: Database;
  /** One more connection of the same role, for the other side of a race. */
  connect(): Promise<pg.Client>;
  /**
   * A connection acting as the POS Backend (`vp_pos_app`), to write the `sales` rows the Admin
   * reads (06 §E.3). Its grants apply, as they would to the POS.
   */
  connectAsPos(): Promise<pg.Client>;
  drop(): Promise<void>;
}

/**
 * A database of its own for tests of real races (04 §F.2 "Concurrency"): they commit on several
 * connections, so they cannot run in the rolled-back transaction of `openTestDb`. It is created on
 * the same server, migrated, seeded and dropped again; the developer's data is never touched.
 */
export async function openScratchDb(): Promise<ScratchDb> {
  const { hostname } = new URL(SUPERUSER_URL);
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
    throw new Error(`scratch databases are only made on localhost, not on ${hostname}`);
  }
  const dropStatement = `drop database if exists ${NAME} with (force)`;
  // The database-level part of packages/database/provisioning/create-roles.sql; roles exist.
  await asSuperuser('postgres', [
    dropStatement,
    `create database ${NAME}`,
    `alter database ${NAME} set timezone to 'UTC'`,
    `revoke all on database ${NAME} from public`,
    `grant connect, create, temporary on database ${NAME} to vp_owner`,
    `grant connect on database ${NAME} to vp_migrator, vp_admin_app, vp_pos_app, vp_readonly`,
  ]);
  await asSuperuser(NAME, [
    'alter schema public owner to vp_owner',
    'revoke all on schema public from public',
  ]);
  await databaseCommand('migrate.ts', 'latest');
  await databaseCommand('seed.ts', 'required');

  const connectionString = onDatabase(TEST_DATABASE_URL, NAME);
  const db = createDb({ connectionString, applicationName: 'vp-admin-api-race' });
  return {
    db,
    connect: async () => {
      const client = new pg.Client({ connectionString, application_name: 'vp-admin-api-other' });
      await client.connect();
      return client;
    },
    connectAsPos: async () => {
      const client = new pg.Client({
        connectionString: onDatabase(SUPERUSER_URL, NAME, 'vp_pos_app'),
        application_name: 'vp-admin-api-pos-seed',
      });
      await client.connect();
      return client;
    },
    drop: async () => {
      await db.destroy();
      await asSuperuser('postgres', [dropStatement]);
    },
  };
}
