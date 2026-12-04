import {
  CLEANUP_EVERY_MS,
  HOUR_MS,
  IDEMPOTENCY_KEY_HOURS,
  JOB_LOCK_KEYS,
  OFFLINE_SWEEP_MS,
  ONLINE_WINDOW_MS,
  PIN_FAILURE_HOURS,
  SESSION_SWEEP_MS,
} from '@/config/constants';
import type { OutboxRepository, PosEvent } from '@/modules/outbox/outbox.repository';
import { closeInvalidSessions } from '@/modules/session/session-closer';
import type { Clock } from '@/shared/clock';

import type { Job } from './scheduler';

/**
 * Offline sweeper (06 §B.9): a device silent for 60 s is marked once (`offline_since`); a
 * terminal left with no online valid device gets one `terminal.heartbeat_lost`. Going offline
 * never ends a session (OD-04).
 */
export function offlineSweeperJob(d: { clock: Clock; outbox: OutboxRepository }): Job {
  return {
    name: 'offline-sweeper',
    everyMs: OFFLINE_SWEEP_MS,
    lockKey: JOB_LOCK_KEYS.offlineSweeper,
    run: (db) =>
      db.transaction().execute(async (trx) => {
        const now = d.clock.now();
        const cutoff = new Date(now.getTime() - ONLINE_WINDOW_MS);
        const marked = await trx
          .updateTable('sales.terminal_devices')
          .set({ offline_since: now })
          .where('revoked_at', 'is', null)
          .where('offline_since', 'is', null)
          .where('last_seen_at', '<', cutoff)
          .returning(['terminal_id', 'last_seen_at'])
          .execute();
        if (marked.length === 0) return null;

        const terminalIds = [...new Set(marked.map((m) => m.terminal_id))];
        const stillOnline = await trx
          .selectFrom('sales.terminal_devices as dv')
          .innerJoin('staff.terminals as t', 't.id', 'dv.terminal_id')
          .select('dv.terminal_id')
          .where('dv.terminal_id', 'in', terminalIds)
          .where('dv.revoked_at', 'is', null)
          .whereRef('dv.device_epoch_at_pairing', '=', 't.device_epoch')
          .where('dv.last_seen_at', '>=', cutoff)
          .execute();
        const online = new Set(stillOnline.map((r) => r.terminal_id));
        const terminals = await trx
          .selectFrom('staff.terminals')
          .select(['id', 'code'])
          .where('id', 'in', terminalIds)
          .execute();
        const events: PosEvent[] = terminals
          .filter((t) => !online.has(t.id))
          .map((t) => {
            const lastSeen = marked
              .filter((m) => m.terminal_id === t.id)
              .reduce((a, m) => (m.last_seen_at > a ? m.last_seen_at : a), new Date(0));
            return {
              type: 'terminal.heartbeat_lost',
              entityType: 'terminal',
              entityId: t.code,
              cashierId: null,
              terminalId: t.id,
              payload: { terminalCode: t.code, lastSeenAt: lastSeen.toISOString() },
              createdAt: now,
            };
          });
        await d.outbox.insertEvents(trx, events);
        return { devices: marked.length, terminals: events.length };
      }),
  };
}

/** Session safety sweep (06 §B.12): catches Admin changes whose NOTIFY was missed. */
export function sessionSweepJob(d: { clock: Clock; outbox: OutboxRepository }): Job {
  return {
    name: 'session-sweep',
    everyMs: SESSION_SWEEP_MS,
    lockKey: JOB_LOCK_KEYS.sessionSweep,
    run: (db) =>
      db.transaction().execute(async (trx) => {
        const ended = await closeInvalidSessions(trx, d.outbox, d.clock.now());
        return ended.length === 0 ? null : { ended: ended.length };
      }),
  };
}

/** `sales.idempotency_keys` older than 48 h (06 §B.12). */
export function idempotencyCleanupJob(d: { clock: Clock }): Job {
  return {
    name: 'idempotency-cleanup',
    everyMs: CLEANUP_EVERY_MS,
    lockKey: JOB_LOCK_KEYS.idempotencyCleanup,
    async run(db) {
      const cutoff = new Date(d.clock.now().getTime() - IDEMPOTENCY_KEY_HOURS * HOUR_MS);
      const result = await db
        .deleteFrom('sales.idempotency_keys')
        .where('created_at', '<', cutoff)
        .executeTakeFirst();
      const deleted = Number(result.numDeletedRows);
      return deleted === 0 ? null : { deleted };
    },
  };
}

/** `sales.pin_failures` older than 24 h (Appendix Z-3). */
export function pinFailureCleanupJob(d: { clock: Clock }): Job {
  return {
    name: 'pin-failure-cleanup',
    everyMs: CLEANUP_EVERY_MS,
    lockKey: JOB_LOCK_KEYS.pinFailureCleanup,
    async run(db) {
      const cutoff = new Date(d.clock.now().getTime() - PIN_FAILURE_HOURS * HOUR_MS);
      const result = await db
        .deleteFrom('sales.pin_failures')
        .where('created_at', '<', cutoff)
        .executeTakeFirst();
      const deleted = Number(result.numDeletedRows);
      return deleted === 0 ? null : { deleted };
    },
  };
}
