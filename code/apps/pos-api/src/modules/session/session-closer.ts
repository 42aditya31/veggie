import type { SessionEndedReason } from '@vp/api-core';
import type { Database } from '@vp/database';
import { sql } from 'kysely';

import type { OutboxRepository, PosEvent } from '@/modules/outbox/outbox.repository';

import { sessionEndedMessage } from './session-reasons';

export interface EndedSession {
  id: number;
  terminalId: number;
  terminalCode: string;
  cashierId: number;
  cashierCode: string;
  reason: SessionEndedReason;
}

export interface CloseScope {
  /** Only these sessions (the validator's lazy close); all open sessions when left out. */
  sessionIds?: readonly number[];
  /**
   * An Admin assignment just made (06 §B.8, [Confirmed] A11): that cashier's session on any other
   * counter ends too. A moment-in-time effect, never a standing rule.
   */
  assigned?: { cashierId: number; terminalId: number };
}

const REASONS: ReadonlySet<string> = new Set<SessionEndedReason>([
  'device_revoked',
  'terminal_locked',
  'admin_signed_out',
  'cashier_disabled',
  'reassigned',
]);
const isReason = (value: string): value is SessionEndedReason => REASONS.has(value);

/**
 * The events of sessions that ended for a reason other than an own sign-out (06 §B.8): the
 * Admin's live view (`terminal_session.changed`, no activity text, PB-OQ-10) and the counter's
 * sign-in screen (`session.ended`, only to that terminal).
 */
export function endedSessionEvents(ended: readonly EndedSession[], now: Date): PosEvent[] {
  return ended.flatMap((s): PosEvent[] => [
    {
      type: 'terminal_session.changed',
      entityType: 'terminal',
      entityId: s.terminalCode,
      cashierId: null,
      terminalId: s.terminalId,
      payload: {
        terminalCode: s.terminalCode,
        cashierCode: s.cashierCode,
        sessionId: s.id,
        change: 'ended',
        reason: s.reason,
      },
      createdAt: now,
    },
    {
      type: 'session.ended',
      entityType: 'terminal',
      entityId: s.terminalCode,
      cashierId: null,
      terminalId: s.terminalId,
      payload: {
        sessionId: s.id,
        terminalCode: s.terminalCode,
        reason: s.reason,
        message: sessionEndedMessage(s.reason) ?? '',
      },
      createdAt: now,
    },
  ]);
}

/**
 * `closeInvalidSessions` (06 §B.8): one idempotent statement that ends every open session the
 * Admin's controls no longer allow, then writes their events. The `ended_at IS NULL` guard makes
 * concurrent closers safe: only the one whose UPDATE returns a row emits its events. Run it inside
 * a transaction.
 */
export async function closeInvalidSessions(
  db: Database,
  outbox: OutboxRepository,
  now: Date,
  scope: CloseScope = {},
): Promise<EndedSession[]> {
  const ids = scope.sessionIds ?? null;
  const assignedCashier = scope.assigned?.cashierId ?? null;
  const assignedTerminal = scope.assigned?.terminalId ?? null;
  const result = await sql<{
    id: string;
    terminal_id: string;
    terminal_code: string;
    cashier_id: string;
    cashier_code: string;
    ended_reason: string;
  }>`
    with candidates as (
      select s.id, t.code as terminal_code, c.code as cashier_code,
             case
               when d.revoked_at is not null or d.device_epoch_at_pairing <> t.device_epoch
                 then 'device_revoked'
               when t.locked then 'terminal_locked'
               when s.session_epoch_at_start < t.session_epoch then 'admin_signed_out'
               when not c.active then 'cashier_disabled'
               when t.assigned_cashier_id is not null and t.assigned_cashier_id <> s.cashier_id
                 then 'reassigned'
               when s.cashier_id = ${assignedCashier}::bigint
                    and s.terminal_id <> ${assignedTerminal}::bigint
                 then 'reassigned'
             end as reason
        from sales.terminal_sessions s
        join sales.terminal_devices d on d.id = s.device_id
        join staff.terminals t on t.id = s.terminal_id
        join staff.cashiers c on c.id = s.cashier_id
       where s.ended_at is null
         and (${ids}::bigint[] is null or s.id = any(${ids}::bigint[]))
    )
    update sales.terminal_sessions s
       set ended_at = ${now}, ended_reason = k.reason, last_seen_at = ${now}
      from candidates k
     where s.id = k.id and k.reason is not null and s.ended_at is null
    returning s.id, s.terminal_id, k.terminal_code, s.cashier_id, k.cashier_code, s.ended_reason
  `.execute(db);

  const ended = result.rows.flatMap((row): EndedSession[] =>
    isReason(row.ended_reason)
      ? [
          {
            id: Number(row.id),
            terminalId: Number(row.terminal_id),
            terminalCode: row.terminal_code,
            cashierId: Number(row.cashier_id),
            cashierCode: row.cashier_code,
            reason: row.ended_reason,
          },
        ]
      : [],
  );
  await outbox.insertEvents(db, endedSessionEvents(ended, now));
  return ended;
}
