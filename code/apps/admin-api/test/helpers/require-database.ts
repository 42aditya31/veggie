import pg from 'pg';

import { TEST_DATABASE_URL } from './test-db';

/**
 * Vitest global setup for the integration project: stops at once, with the fix, when the
 * database is not running or not migrated, instead of failing every test with a connection error.
 */
export default async function requireDatabase(): Promise<void> {
  const client = new pg.Client({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3_000,
  });
  let seeded: boolean;
  try {
    await client.connect();
    const rows = await client.query<{ seeded: boolean }>(
      `select exists (select 1 from platform.store_settings)
          and exists (select 1 from catalog.categories)
          and exists (select 1 from finance.expense_categories) as seeded`,
    );
    seeded = rows.rows[0]?.seeded === true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `admin-api integration tests need the local database (${reason}). ` +
        'From code/: pnpm db:up && pnpm db:migrate && pnpm --filter @vp/database seed:required',
      { cause: error },
    );
  } finally {
    await client.end().catch(() => undefined);
  }
  if (!seeded) {
    throw new Error(
      'admin-api integration tests need the required seed (14 §8). ' +
        'From code/: pnpm --filter @vp/database seed:required',
    );
  }
}
