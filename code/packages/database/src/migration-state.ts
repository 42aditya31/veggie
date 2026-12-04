import pg from 'pg';

import type { Database } from './client';

/** The newest file in migrations/ (a unit test keeps the two equal). */
export const LATEST_MIGRATION = '202612041002_inventory_foreign_key_indexes';

/** The database is older than this build: someone has to run the migrations first (12 §5). */
export class MigrationsPendingError extends Error {
  override readonly name = 'MigrationsPendingError';

  constructor() {
    super(
      `The database is not up to date: migration ${LATEST_MIGRATION} is not applied. ` +
        'Run the migrations first (pnpm db:migrate).',
    );
  }
}

/** The view itself comes with a migration, so a database without it is behind too. */
const UNDEFINED_TABLE = '42P01';

/**
 * Throws {@link MigrationsPendingError} unless this build's newest migration is applied (04 §G).
 * Any other error means the database could not be asked.
 */
export async function checkMigrations(db: Database): Promise<void> {
  const row = await db
    .selectFrom('platform.applied_migrations')
    .select('name')
    .where('name', '=', LATEST_MIGRATION)
    .executeTakeFirst()
    .catch((error: unknown) => {
      if (error instanceof pg.DatabaseError && error.code === UNDEFINED_TABLE) return undefined;
      throw error;
    });
  if (!row) throw new MigrationsPendingError();
}
