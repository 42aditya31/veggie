import type { Database } from '@vp/database';

/** What the dashboard reads itself; the rest comes from the other modules' services. */
export function createDashboardRepository() {
  return {
    /** Whether the business date has been closed (a reopened day counts as open). */
    async dayClosed(db: Database, date: string): Promise<boolean> {
      const row = await db
        .selectFrom('finance.day_closes')
        .select('id')
        .where('business_date', '=', date)
        .where('status', '=', 'closed')
        .executeTakeFirst();
      return row !== undefined;
    },
  };
}

export type DashboardRepository = ReturnType<typeof createDashboardRepository>;
