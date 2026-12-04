import type { Database } from '@vp/database';

/** The day-close record, as reopening needs it (14 §4.5). */
export function createDayCloseRepository() {
  return {
    /** The record of a business date, locked for a change. */
    lock: (db: Database, date: string) =>
      db
        .selectFrom('finance.day_closes')
        .select(['id', 'status'])
        .where('business_date', '=', date)
        .forUpdate()
        .executeTakeFirst(),

    async reopen(
      db: Database,
      id: number,
      change: { userId: number; at: Date; reason: string | null },
    ): Promise<void> {
      await db
        .updateTable('finance.day_closes')
        .set({
          status: 'reopened',
          reopened_by_user_id: change.userId,
          reopened_at: change.at,
          reopen_reason: change.reason,
        })
        .where('id', '=', id)
        .execute();
    },
  };
}

export type DayCloseRepository = ReturnType<typeof createDayCloseRepository>;
