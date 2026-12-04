import type { Database } from '@vp/database';
import pg from 'pg';

import { saveAnswerIn } from './idempotency-scope';

/**
 * Runs `work` in one transaction (14 §6). A deadlock rolls everything back, so it is retried once;
 * a second one reaches the error map as `503 BUSY_RETRY` (04 §B.6). `work` must only touch the
 * database: it may run twice.
 */
export async function inTransaction<T>(
  db: Database,
  work: (trx: Database) => Promise<T>,
): Promise<T> {
  // A request with an Idempotency-Key saves its answer in the same transaction (review F-04).
  const run = (trx: Database) =>
    work(trx).then(async (result) => {
      await saveAnswerIn(trx, result);
      return result;
    });
  try {
    return await db.transaction().execute(run);
  } catch (error) {
    if (!(error instanceof pg.DatabaseError) || error.code !== '40P01') throw error;
    return db.transaction().execute(run);
  }
}
