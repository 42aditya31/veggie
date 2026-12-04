import { HOUR_MS, IDEMPOTENCY_KEY_HOURS, JOB_LOCK_KEYS } from '@/config/constants';
import type { Clock } from '@/shared/clock';

import type { Job } from './scheduler';

/** Deletes `Idempotency-Key` records older than 48 h (04 §B.8, 13 §6). */
export function idempotencyCleanupJob(d: { clock: Clock }): Job {
  return {
    name: 'idempotency-cleanup',
    everyMs: HOUR_MS,
    lockKey: JOB_LOCK_KEYS.idempotencyCleanup,
    async run(db) {
      const cutoff = new Date(d.clock.now().getTime() - IDEMPOTENCY_KEY_HOURS * HOUR_MS);
      const result = await db
        .deleteFrom('platform.idempotency_keys')
        .where('created_at', '<', cutoff)
        .executeTakeFirst();
      return { deleted: Number(result.numDeletedRows) };
    },
  };
}
