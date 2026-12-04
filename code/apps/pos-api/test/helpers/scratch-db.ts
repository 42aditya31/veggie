import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import pg from 'pg';

/**
 * Integration tests run in a database of their own (06 §F.8): created on the local server,
 * migrated, seeded with the required seed, and dropped after the run. The developer's data is
 * never touched. Two runs at once would share it; a leftover of a killed run is dropped first.
 */
export const SCRATCH_NAME = 'vp_pos_api_test';
const DATABASE_PACKAGE = fileURLToPath(new URL('../../../../packages/database', import.meta.url));

/** Creating a database needs the superuser of the local Docker / CI server, never a remote one. */
export const SUPERUSER_URL =
  process.env.POS_API_TEST_SUPERUSER_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';
/** The app connects as its real role, so a missing grant fails a test (14 §2.3). */
const POS_APP_URL =
  process.env.POS_API_TEST_DATABASE_URL ??
  'postgres://vp_pos_app:vp_pos_app_dev@localhost:5432/veggiepoint';

export const onDatabase = (url: string, database: string, role?: string): string => {
  const target = new URL(url);
  target.pathname = `/${database}`;
  if (role !== undefined) target.searchParams.set('options', `-c role=${role}`);
  return target.toString();
};

/** The scratch database as vp_pos_app (the app under test). */
export const posAppUrl = (): string => onDatabase(POS_APP_URL, SCRATCH_NAME);
/** The scratch database as the superuser (fixtures, Admin-side changes, assertions). */
export const superuserUrl = (): string => onDatabase(SUPERUSER_URL, SCRATCH_NAME);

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

async function databaseCommand(script: string, command: string): Promise<void> {
  await promisify(execFile)(process.execPath, ['--import', 'tsx', `src/cli/${script}`, command], {
    cwd: DATABASE_PACKAGE,
    env: {
      ...process.env,
      MIGRATION_DATABASE_URL: onDatabase(SUPERUSER_URL, SCRATCH_NAME, 'vp_owner'),
    },
  });
}

const dropStatement = `drop database if exists ${SCRATCH_NAME} with (force)`;

/** Vitest globalSetup for the integration project. */
export async function setup(): Promise<void> {
  const { hostname } = new URL(SUPERUSER_URL);
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
    throw new Error(`scratch databases are only made on localhost, not on ${hostname}`);
  }
  try {
    await asSuperuser('postgres', [
      dropStatement,
      `create database ${SCRATCH_NAME}`,
      `alter database ${SCRATCH_NAME} set timezone to 'UTC'`,
      `revoke all on database ${SCRATCH_NAME} from public`,
      `grant connect, create, temporary on database ${SCRATCH_NAME} to vp_owner`,
      `grant connect on database ${SCRATCH_NAME} to vp_migrator, vp_admin_app, vp_pos_app, vp_readonly`,
    ]);
  } catch (error) {
    throw new Error(
      `PostgreSQL is not reachable for the POS integration tests. Run \`pnpm db:up\` first. (${String(error)})`,
    );
  }
  await asSuperuser(SCRATCH_NAME, [
    'alter schema public owner to vp_owner',
    'revoke all on schema public from public',
  ]);
  await databaseCommand('migrate.ts', 'latest');
  await databaseCommand('seed.ts', 'required');
}

export async function teardown(): Promise<void> {
  await asSuperuser('postgres', [dropStatement]);
}
