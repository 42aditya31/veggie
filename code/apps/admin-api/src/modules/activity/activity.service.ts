import { type ActivityQuery, type ActivityResponse, ActivityType } from '@vp/admin-contracts';
import type { Database } from '@vp/database';

import type { AdminActor } from '@/shared/actor';
import { maskAmounts } from '@/shared/mask';
import { can } from '@/shared/permissions';

import type { ActivityRepository } from './activity.repository';

/** The bell's "Activity" and the dashboard's "Live counter activity" (04 #90). */
export function createActivityService(d: { db: Database; repo: ActivityRepository }) {
  return {
    /** The Manager reads "Salary ₹ •••• paid · Pooja": staff lines without amounts (04 §E.5). */
    async list(actor: AdminActor, query: ActivityQuery): Promise<ActivityResponse> {
      const showAmounts = can(actor, 'finance:view_cost_profit');
      const rows = await d.repo.page(d.db, {
        types: query.types,
        before: query.cursor === undefined ? null : Number(query.cursor),
        limit: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: page.map((row) => {
          const activityType = ActivityType.parse(row.activity_type);
          const text = row.text ?? '';
          return {
            seq: row.seq,
            activityType,
            text: activityType === 'staff' && !showAmounts ? maskAmounts(text) : text,
            at: row.created_at.toISOString(),
            entity: { type: row.entity_type, id: row.entity_id },
            terminalCode: row.terminal_code,
          };
        }),
        nextCursor: rows.length > query.limit && last ? String(last.seq) : null,
      };
    },
  };
}

export type ActivityService = ReturnType<typeof createActivityService>;
