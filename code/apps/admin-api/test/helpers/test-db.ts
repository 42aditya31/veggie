import type { Database, DB } from '@vp/database';
import '@vp/database'; // registers the pg type parsers (int8 → number, date → text)
import {
  CompiledQuery,
  type DatabaseConnection,
  Kysely,
  PostgresAdapter,
  PostgresDriver,
  PostgresIntrospector,
  type PostgresPool,
  PostgresQueryCompiler,
} from 'kysely';
import pg from 'pg';

/**
 * Integration tests connect as the real app role, so missing grants fail tests too (14 §2.3).
 * Local default: the dev database from `pnpm db:up`; CI sets ADMIN_API_TEST_DATABASE_URL.
 */
export const TEST_DATABASE_URL =
  process.env.ADMIN_API_TEST_DATABASE_URL ??
  'postgres://vp_admin_app:vp_admin_app_dev@localhost:5432/veggiepoint';

/** A pg client that Kysely may "release" back to a pool of one. */
class PinnedClient extends pg.Client {
  release(): void {
    // The test owns the connection; it is closed by TestDb.rollback().
  }
}

/** Services open transactions with `db.transaction()`; inside a test they become savepoints. */
class SavepointDriver extends PostgresDriver {
  #depth = 0;

  override async beginTransaction(connection: DatabaseConnection): Promise<void> {
    this.#depth += 1;
    await connection.executeQuery(CompiledQuery.raw(`savepoint sp_${this.#depth}`));
  }

  override async commitTransaction(connection: DatabaseConnection): Promise<void> {
    await connection.executeQuery(CompiledQuery.raw(`release savepoint sp_${this.#depth}`));
    this.#depth -= 1;
  }

  override async rollbackTransaction(connection: DatabaseConnection): Promise<void> {
    await connection.executeQuery(CompiledQuery.raw(`rollback to savepoint sp_${this.#depth}`));
    await connection.executeQuery(CompiledQuery.raw(`release savepoint sp_${this.#depth}`));
    this.#depth -= 1;
  }
}

export interface TestDb {
  db: Database;
  /** Runs `work`, then undoes what it wrote: the next request sees the same rows again. */
  undone<T>(work: () => Promise<T>): Promise<T>;
  /** Rolls back everything the test wrote and closes the connection. */
  rollback(): Promise<void>;
}

/**
 * One connection, one transaction per test, rolled back at the end (04 §F.2): tests see their own
 * rows and leave the database unchanged. Requests within a test must run one after another (a
 * single connection); concurrency tests need separate connections and their own cleanup.
 */
export async function openTestDb(): Promise<TestDb> {
  const client = new PinnedClient({
    connectionString: TEST_DATABASE_URL,
    application_name: 'vp-admin-api-test',
    // A stalled connect (e.g. a local Docker VM's port forward) fails the test with a clear
    // error instead of hanging until the hook timeout.
    connectionTimeoutMillis: 5_000,
  });
  await client.connect();
  await client.query('begin');
  const pool: PostgresPool = {
    connect: () => Promise.resolve(client),
    end: () => Promise.resolve(),
    options: {},
  };
  const db = new Kysely<DB>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new SavepointDriver({ pool }),
      createIntrospector: (k) => new PostgresIntrospector(k),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  return {
    db,
    undone: async (work) => {
      await client.query('savepoint undone');
      try {
        return await work();
      } finally {
        await client.query('rollback to savepoint undone');
        await client.query('release savepoint undone');
      }
    },
    rollback: async () => {
      await client.query('rollback');
      await client.end();
    },
  };
}
