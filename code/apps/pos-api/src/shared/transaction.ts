import type { Database } from '@vp/database';
import pg from 'pg';

/**
 * Runs `work` in one transaction (06 §E.6). A deadlock rolls everything back, so it is retried
 * once (`withTxnRetry`); a second one reaches the error map as `503 BUSY_RETRY`. `work` must only
 * touch the database: it may run twice.
 */
export async function inTransaction<T>(
  db: Database,
  work: (trx: Database) => Promise<T>,
): Promise<T> {
  try {
    return await db.transaction().execute(work);
  } catch (error) {
    if (!(error instanceof pg.DatabaseError) || error.code !== '40P01') throw error;
    return db.transaction().execute(work);
  }
}
