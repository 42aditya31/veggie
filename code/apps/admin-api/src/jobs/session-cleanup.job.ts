import { DAY_MS, ENDED_SESSION_DAYS, HOUR_MS, JOB_LOCK_KEYS } from '@/config/constants';
import type { Clock } from '@/shared/clock';

import type { Job } from './scheduler';

/** Deletes sessions revoked or expired more than 7 days ago (04 §B.8). */
export function sessionCleanupJob(d: { clock: Clock }): Job {
  return {
    name: 'session-cleanup',
    everyMs: HOUR_MS,
    lockKey: JOB_LOCK_KEYS.sessionCleanup,
    async run(db) {
      const cutoff = new Date(d.clock.now().getTime() - ENDED_SESSION_DAYS * DAY_MS);
      const result = await db
        .deleteFrom('platform.admin_sessions')
        .where((eb) => eb.or([eb('revoked_at', '<', cutoff), eb('expires_at', '<', cutoff)]))
        .executeTakeFirst();
      return { deleted: Number(result.numDeletedRows) };
    },
  };
}
