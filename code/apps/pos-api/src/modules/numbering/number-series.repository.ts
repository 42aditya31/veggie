import type { Database } from '@vp/database';
import { formatSeriesCode } from '@vp/domain';
import { sql } from 'kysely';

export type PosSeriesKey = 'VP-C' | 'VP-R';

const PAD = 6;

/**
 * Bill and credit-note numbers (06 §B.4, F10): the series row is locked by the UPDATE until the
 * transaction ends, so numbers are gapless and never repeat; a rollback releases the number. A
 * missing financial-year row is created on first use (Appendix Z-1; RLS keeps POS to its rows).
 */
export function createNumberSeriesRepository() {
  return {
    async allocate(db: Database, key: PosSeriesKey, fy: string): Promise<string> {
      await sql`
        insert into platform.number_series (series_key, fy_code, next_value, pad, owner_app)
        values (${key}, ${fy}, 1, ${PAD}, 'pos')
        on conflict do nothing`.execute(db);
      const row = await db
        .updateTable('platform.number_series')
        .set((eb) => ({ next_value: eb('next_value', '+', 1) }))
        .where('series_key', '=', key)
        .where('fy_code', '=', fy)
        .returning(['next_value', 'pad'])
        .executeTakeFirstOrThrow();
      return formatSeriesCode(key, fy, row.next_value - 1, row.pad);
    },

    /** The number the next sale would take, without locking: a preview only ([Confirmed] B4). */
    async peek(db: Database, key: PosSeriesKey, fy: string): Promise<string> {
      const row = await db
        .selectFrom('platform.number_series')
        .select(['next_value', 'pad'])
        .where('series_key', '=', key)
        .where('fy_code', '=', fy)
        .executeTakeFirst();
      return formatSeriesCode(key, fy, row?.next_value ?? 1, row?.pad ?? PAD);
    },
  };
}

export type NumberSeriesRepository = ReturnType<typeof createNumberSeriesRepository>;
