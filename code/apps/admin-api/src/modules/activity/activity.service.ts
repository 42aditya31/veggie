import { type ActivityQuery, type ActivityResponse, ActivityType } from '@vp/admin-contracts';
import type { Database } from '@vp/database';

import type { ActivityRepository } from './activity.repository';

/** The bell's "Activity" and the dashboard's "Live counter activity" (04 #90). */
export function createActivityService(d: { db: Database; repo: ActivityRepository }) {
  return {
    async list(query: ActivityQuery): Promise<ActivityResponse> {
      const rows = await d.repo.page(d.db, {
        types: query.types,
        before: query.cursor === undefined ? null : Number(query.cursor),
        limit: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: page.map((row) => ({
          seq: row.seq,
          activityType: ActivityType.parse(row.activity_type),
          text: row.text ?? '',
          at: row.created_at.toISOString(),
          entity: { type: row.entity_type, id: row.entity_id },
          terminalCode: row.terminal_code,
        })),
        nextCursor: rows.length > query.limit && last ? String(last.seq) : null,
      };
    },
  };
}

export type ActivityService = ReturnType<typeof createActivityService>;
