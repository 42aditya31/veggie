import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresDialect,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import pg from 'pg';

import type { Database } from './client';
import type { DB } from './generated/db';

/**
 * A Kysely instance that compiles queries but never touches a database. Every query "succeeds"
 * with no rows. Use it in unit tests that need a `Database` but no data.
 */
export function createDummyDb(): Database {
  return new Kysely<DB>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (db) => new PostgresIntrospector(db),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
}

/** A real pool pointed at a closed local port: every query fails fast with ECONNREFUSED. */
export function createUnreachableDb(): Database {
  const pool = new pg.Pool({ host: '127.0.0.1', port: 1, connectionTimeoutMillis: 500, max: 1 });
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
