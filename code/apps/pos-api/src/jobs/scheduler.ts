import type { Database } from '@vp/database';
import type { Logger } from '@vp/server-core';
import { sql } from 'kysely';

/** A background job (06 §B.12). `run` returns counts to log, or null when it had nothing to do. */
export interface Job {
  name: string;
  everyMs: number;
  /** `pg_try_advisory_lock` key: during a rolling restart only one container runs the job. */
  lockKey: number;
  run: (db: Database) => Promise<Record<string, number> | null>;
}

/**
 * The in-process scheduler (06 §B.12): one timer per job. Each run holds the job's advisory lock
 * on one pooled connection and releases it in `finally`; runs are never inside a request's
 * transaction. Failures are logged and reported, and the job runs again on its next tick.
 */
export function createScheduler(d: {
  db: Database;
  jobs: readonly Job[];
  logger: Logger;
  onError: (error: unknown, job: Job) => void;
}) {
  const timers: NodeJS.Timeout[] = [];
  const running = new Set<Promise<void>>();

  /** One run, unless another process holds the lock. */
  function runOnce(job: Job): Promise<'ran' | 'locked'> {
    return d.db.connection().execute(async (db) => {
      const lock = await sql<{
        locked: boolean;
      }>`select pg_try_advisory_lock(${job.lockKey}) as locked`.execute(db);
      if (lock.rows[0]?.locked !== true) return 'locked';
      try {
        const counts = await job.run(db);
        if (counts) d.logger.info({ job: job.name, ...counts }, 'background job finished');
        return 'ran';
      } finally {
        await sql`select pg_advisory_unlock(${job.lockKey})`.execute(db);
      }
    });
  }

  function tick(job: Job): void {
    const run: Promise<void> = runOnce(job)
      .then(() => undefined)
      .catch((error: unknown) => {
        d.logger.error({ err: error, job: job.name }, 'background job failed');
        d.onError(error, job);
      })
      .finally(() => {
        running.delete(run);
      });
    running.add(run);
  }

  return {
    runOnce,

    /** After the server listens (main.ts). */
    start(): void {
      if (timers.length > 0) return;
      for (const job of d.jobs) {
        const timer = setInterval(() => {
          tick(job);
        }, job.everyMs);
        timer.unref();
        timers.push(timer);
      }
    },

    /** On shutdown: no new runs; waits for the ones in progress. */
    async stop(): Promise<void> {
      for (const timer of timers) clearInterval(timer);
      timers.length = 0;
      await Promise.all([...running]);
    },
  };
}

export type Scheduler = ReturnType<typeof createScheduler>;
