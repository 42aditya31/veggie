import type { Database } from '@vp/database';

import { PIN_FAILURE_LIMIT, PIN_FAILURE_WINDOW_MS, PIN_LOCK_MS } from '@/config/constants';

export type PinKind = 'sign_in' | 'approval';

export interface PinScope {
  kind: PinKind;
  terminalId: number;
  /** The cashier signing in; null for approvals, which lock per terminal (PB-OQ-8). */
  cashierId: number | null;
}

/**
 * When a lock from these failure times (ms, oldest first) ends, or null: any run of 5 failures
 * within 10 minutes locks for 5 minutes from its 5th (02 §6.2). Pure.
 */
export function lockEnd(times: readonly number[], now: Date): Date | null {
  for (let i = PIN_FAILURE_LIMIT - 1; i < times.length; i += 1) {
    const fifth = times[i] ?? 0;
    const first = times[i - (PIN_FAILURE_LIMIT - 1)] ?? 0;
    if (fifth - first <= PIN_FAILURE_WINDOW_MS) {
      const until = new Date(fifth + PIN_LOCK_MS);
      if (until > now) return until;
    }
  }
  return null;
}

/**
 * PIN lockout (02 §6.2, 06 §F.2–F.3), counted in `sales.pin_failures` so a restart does not reset
 * it: 5 wrong PINs within 10 minutes lock for 5 minutes from the 5th. Failures before the scope's
 * last success do not count (`since`).
 */
export function createPinGuard() {
  return {
    /** When the lock ends, or null when not locked. */
    async lockedUntil(
      db: Database,
      scope: PinScope,
      now: Date,
      since: Date | null,
    ): Promise<Date | null> {
      const windowStart = new Date(now.getTime() - PIN_FAILURE_WINDOW_MS - PIN_LOCK_MS);
      const from = since && since > windowStart ? since : windowStart;
      let query = db
        .selectFrom('sales.pin_failures')
        .select('created_at')
        .where('kind', '=', scope.kind)
        .where('terminal_id', '=', scope.terminalId)
        .where('created_at', '>', from)
        .orderBy('created_at');
      query =
        scope.cashierId === null
          ? query.where('cashier_id', 'is', null)
          : query.where('cashier_id', '=', scope.cashierId);
      const times = (await query.execute()).map((r) => r.created_at.getTime());
      return lockEnd(times, now);
    },

    async recordFailure(db: Database, scope: PinScope, deviceId: number, now: Date): Promise<void> {
      await db
        .insertInto('sales.pin_failures')
        .values({
          kind: scope.kind,
          terminal_id: scope.terminalId,
          cashier_id: scope.cashierId,
          device_id: deviceId,
          created_at: now,
        })
        .execute();
    },
  };
}

export type PinGuard = ReturnType<typeof createPinGuard>;
