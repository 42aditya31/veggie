import type { Database } from '@vp/database';

/** The activity feed: outbox rows that carry an activity line (04 #90, index (activity_type, seq desc)). */
export function createActivityRepository() {
  return {
    /** Newest first, older than `before` when given. */
    page: (
      db: Database,
      filter: { types: readonly string[] | undefined; before: number | null; limit: number },
    ) => {
      let query = db
        .selectFrom('platform.app_events as e')
        .leftJoin('staff.terminals as t', 't.id', 'e.terminal_id')
        .select([
          'e.seq',
          'e.activity_type',
          'e.text',
          'e.created_at',
          'e.entity_type',
          'e.entity_id',
          't.code as terminal_code',
        ])
        .where('e.activity_type', 'is not', null);
      if (filter.types !== undefined) query = query.where('e.activity_type', 'in', filter.types);
      if (filter.before !== null) query = query.where('e.seq', '<', filter.before);
      return query.orderBy('e.seq', 'desc').limit(filter.limit).execute();
    },
  };
}

export type ActivityRepository = ReturnType<typeof createActivityRepository>;
