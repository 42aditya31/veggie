import type { Database } from '@vp/database';
import { formatSeriesCode } from '@vp/domain';

/** The Admin-owned code series (14 §4.1), rows written by the required seed. */
export type AdminSeriesKey = 'EMP' | 'SAL' | 'ADV' | 'EXP' | 'CSH' | 'POS' | 'VP-P';

/**
 * Document codes from `platform.number_series`. Allocation updates the row, which holds its lock
 * to the end of the transaction, so codes never repeat or skip on rollback (14 §6: number_series
 * comes first in the lock order, after the PIN-change lock).
 */
export function createNumberSeriesRepository() {
  return {
    /**
     * Locks series rows in key order at the start of a command (14 §6), when which codes it
     * takes is only known later (e.g. a salary payment that also books a recovery).
     */
    async lock(db: Database, seriesKeys: readonly AdminSeriesKey[], fyCode = ''): Promise<void> {
      await db
        .selectFrom('platform.number_series')
        .select('series_key')
        .where('series_key', 'in', seriesKeys)
        .where('fy_code', '=', fyCode)
        .orderBy('series_key')
        .forUpdate()
        .execute();
    },

    /**
     * The row of a financial-year series, made on its first use (OD-11: a new year restarts at 1).
     * Call before {@link allocate}; the number keeps no gap when the command rolls back.
     */
    async ensure(
      db: Database,
      seriesKey: AdminSeriesKey,
      fyCode: string,
      pad: number,
    ): Promise<void> {
      await db
        .insertInto('platform.number_series')
        .values({ series_key: seriesKey, fy_code: fyCode, next_value: 1, pad, owner_app: 'admin' })
        .onConflict((oc) => oc.columns(['series_key', 'fy_code']).doNothing())
        .execute();
    },

    async allocate(db: Database, seriesKey: AdminSeriesKey, fyCode = ''): Promise<string> {
      const row = await db
        .updateTable('platform.number_series')
        .set((eb) => ({ next_value: eb('next_value', '+', 1) }))
        .where('series_key', '=', seriesKey)
        .where('fy_code', '=', fyCode)
        .returning(['next_value', 'pad'])
        .executeTakeFirst();
      if (!row) throw new Error(`number series ${seriesKey} has no row: run the required seed`);
      return formatSeriesCode(seriesKey, fyCode, row.next_value - 1, row.pad);
    },

    /** The code the next allocation would give, without taking it (e.g. `nextEmployeeCode`). */
    async peek(db: Database, seriesKey: AdminSeriesKey, fyCode = ''): Promise<string> {
      const row = await db
        .selectFrom('platform.number_series')
        .select(['next_value', 'pad'])
        .where('series_key', '=', seriesKey)
        .where('fy_code', '=', fyCode)
        .executeTakeFirst();
      if (!row) throw new Error(`number series ${seriesKey} has no row: run the required seed`);
      return formatSeriesCode(seriesKey, fyCode, row.next_value, row.pad);
    },
  };
}

export type NumberSeriesRepository = ReturnType<typeof createNumberSeriesRepository>;
