import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';

import type { DB } from './generated/db';

/**
 * Money (paise) and quantities (milli-units) are `bigint` columns but `number` in TypeScript
 * (02 §9 F1). pg returns int8 as a string by default, so parse it here and fail loudly if a value
 * is ever beyond Number's safe range rather than silently losing precision.
 */
const parseInt8 = (value: string): number => {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) {
    throw new RangeError(`int8 value ${value} exceeds Number.MAX_SAFE_INTEGER`);
  }
  return n;
};
pg.types.setTypeParser(pg.types.builtins.INT8, parseInt8);

/**
 * Business dates (`date` columns) travel as `YYYY-MM-DD` text (13 §3, ADR-013). pg's default
 * parser builds a JS Date at local midnight, which shifts the day in any non-UTC process
 * (2026-11-30 in IST becomes 2026-11-29T18:30Z). Keep the text as stored.
 */
pg.types.setTypeParser(pg.types.builtins.DATE, (value: string) => value);

export interface CreateDbOptions {
  /** Role-specific URL: vp_admin_app for admin-api, vp_pos_app for pos-api (14 §2.2). */
  connectionString: string;
  /** Shown in pg_stat_activity, e.g. "vp-admin-api". */
  applicationName: string;
  /** Pool size; 14 §9 sets 10 per backend. */
  max?: number;
  /** An idle connection broke, e.g. the database restarted. The pool replaces it by itself. */
  onConnectionLost?: (error: Error) => void;
  /** Every query's SQL (never its values) and how long it took. */
  onQuery?: (query: { sql: string; ms: number }) => void;
}

export type Database = Kysely<DB>;

/** Creates the pooled Kysely instance a backend uses for all queries. Call `destroy()` on shutdown. */
export function createDb({
  connectionString,
  applicationName,
  max = 10,
  onConnectionLost,
  onQuery,
}: CreateDbOptions): Database {
  const pool = new pg.Pool({ connectionString, application_name: applicationName, max });
  // Without a listener Node stops the whole process. pg hangs the client on its error, so only
  // the message is passed on: the error itself is not fit for a log.
  pool.on('error', (error) => {
    onConnectionLost?.(new Error(`idle database connection lost: ${error.message}`));
  });
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool }),
    ...(onQuery
      ? {
          log: (event) => {
            if (event.level === 'query') {
              onQuery({ sql: event.query.sql, ms: event.queryDurationMillis });
            }
          },
        }
      : {}),
  });
}

/**
 * A connection of its own for `LISTEN` (04 §B.9), outside the pool: it stays open for the life of
 * the process. The caller ends it.
 */
export async function connectListener({
  connectionString,
  applicationName,
}: Omit<CreateDbOptions, 'max'>): Promise<pg.Client> {
  const client = new pg.Client({ connectionString, application_name: applicationName });
  await client.connect();
  return client;
}

/** Readiness probe: `SELECT 1` must answer within `timeoutMs` (04 §C.17, 06 §G). */
export async function checkConnection<T>(db: Kysely<T>, timeoutMs = 1000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`database did not answer within ${timeoutMs} ms`));
    }, timeoutMs);
  });
  try {
    await Promise.race([sql`select 1`.execute(db), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
