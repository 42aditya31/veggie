import { businessDate } from '@vp/domain';

import {
  DAY_MS,
  EVENT_RETENTION_BATCH,
  EVENT_RETENTION_DAYS,
  HOUR_MS,
  JOB_LOCK_KEYS,
} from '@/config/constants';
import type { Clock } from '@/shared/clock';

import type { Job } from './scheduler';

/**
 * Deletes events older than 30 days (04 §B.8, 14 §4.1), in batches. Runs hourly but acts once
 * per business day, after 03:00 IST: the business date three hours ago is then today's.
 */
export function eventRetentionJob(d: { clock: Clock; batchSize?: number }): Job {
  const batchSize = d.batchSize ?? EVENT_RETENTION_BATCH;
  let doneOn: string | null = null;
  return {
    name: 'event-retention',
    everyMs: HOUR_MS,
    lockKey: JOB_LOCK_KEYS.eventRetention,
    async run(db) {
      const now = d.clock.now();
      const today = businessDate(now);
      const afterThree = businessDate(new Date(now.getTime() - 3 * HOUR_MS)) === today;
      if (!afterThree || doneOn === today) return null;
      const cutoff = new Date(now.getTime() - EVENT_RETENTION_DAYS * DAY_MS);
      let deleted = 0;
      for (;;) {
        const result = await db
          .deleteFrom('platform.app_events')
          .where('seq', 'in', (eb) =>
            eb
              .selectFrom('platform.app_events')
              .select('seq')
              .where('created_at', '<', cutoff)
              .orderBy('seq')
              .limit(batchSize),
          )
          .executeTakeFirst();
        const batch = Number(result.numDeletedRows);
        deleted += batch;
        if (batch < batchSize) break;
      }
      doneOn = today;
      return { deleted };
    },
  };
}
