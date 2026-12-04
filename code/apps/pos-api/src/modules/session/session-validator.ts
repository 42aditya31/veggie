import {
  type SessionEndedReason,
  SessionEndedReason as SessionEndedReasonSchema,
} from '@vp/api-core';
import type { Database } from '@vp/database';
import { CashierRole } from '@vp/pos-contracts';

import type { OutboxRepository } from '@/modules/outbox/outbox.repository';
import type { Actor, DeviceContext } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { inTransaction } from '@/shared/transaction';

import { closeInvalidSessions } from './session-closer';

export type SessionCheck =
  | { state: 'active'; actor: Actor }
  /** No such session, or it belongs to another device. */
  | { state: 'none' }
  | { state: 'ended'; reason: SessionEndedReason }
  /** The session's device is no longer paired: the counter must pair again. */
  | { state: 'device_revoked' };

/** A stored `ended_reason`; an unknown value (never written by this code) reads as a sign-out. */
const asReason = (value: string | null): SessionEndedReason =>
  SessionEndedReasonSchema.safeParse(value).data ?? 'signed_out';

/**
 * Device resolution and the one-query session validator (06 §B.7). A session the Admin's controls
 * no longer allow is closed on the spot (lazy close, same routine and events as the ender), so
 * the confirmed behaviour holds even if the LISTEN connection missed the Admin's event.
 */
export function createSessionValidator(d: {
  db: Database;
  outbox: OutboxRepository;
  clock: Clock;
  /** The close routine; tests pass one that changes state first, to reproduce a race. */
  close?: typeof closeInvalidSessions;
}) {
  const close = d.close ?? closeInvalidSessions;

  async function resolveDevice(deviceHash: Buffer): Promise<DeviceContext | null> {
    const row = await d.db
      .selectFrom('sales.terminal_devices as d')
      .innerJoin('staff.terminals as t', 't.id', 'd.terminal_id')
      .select(['d.id as deviceId', 'd.terminal_id as terminalId', 't.code', 't.name'])
      .where('d.token_hash', '=', deviceHash)
      .where('d.revoked_at', 'is', null)
      .whereRef('d.device_epoch_at_pairing', '=', 't.device_epoch')
      .executeTakeFirst();
    return row
      ? {
          deviceId: row.deviceId,
          terminalId: row.terminalId,
          terminalCode: row.code,
          terminalName: row.name,
        }
      : null;
  }

  /**
   * `retries`: when the lazy close finds nothing to close and the session is still open, Admin
   * undid the change in between (review PR #2, F-05): check again instead of answering "ended".
   */
  async function check(
    sessionHash: Buffer,
    deviceHash: Buffer,
    retries = 1,
  ): Promise<SessionCheck> {
    const row = await d.db
      .selectFrom('sales.terminal_sessions as s')
      .innerJoin('sales.terminal_devices as d', 'd.id', 's.device_id')
      .innerJoin('staff.terminals as t', 't.id', 's.terminal_id')
      .innerJoin('staff.cashiers as c', 'c.id', 's.cashier_id')
      .select([
        's.id as sessionId',
        's.started_at as startedAt',
        's.ended_at as endedAt',
        's.ended_reason as endedReason',
        's.session_epoch_at_start as sessionEpochAtStart',
        't.id as terminalId',
        't.code as terminalCode',
        't.name as terminalName',
        't.location as terminalLocation',
        't.locked',
        't.session_epoch as sessionEpoch',
        't.assigned_cashier_id as assignedCashierId',
        't.device_epoch as deviceEpoch',
        'c.id as cashierId',
        'c.code as cashierCode',
        'c.name',
        'c.short_name as shortName',
        'c.role',
        'c.active',
        'd.id as deviceId',
        'd.revoked_at as revokedAt',
        'd.device_epoch_at_pairing as deviceEpochAtPairing',
      ])
      .where('s.token_hash', '=', sessionHash)
      .where('d.token_hash', '=', deviceHash)
      .executeTakeFirst();

    if (!row) return { state: 'none' };
    if (row.endedAt !== null) return { state: 'ended', reason: asReason(row.endedReason) };

    const invalid =
      row.revokedAt !== null ||
      row.deviceEpochAtPairing !== row.deviceEpoch ||
      row.locked ||
      row.sessionEpochAtStart < row.sessionEpoch ||
      !row.active ||
      (row.assignedCashierId !== null && row.assignedCashierId !== row.cashierId);
    // Credential version is ignored: a PIN reset keeps the running session (OD-08).
    if (invalid) {
      const now = d.clock.now();
      const ended = await inTransaction(d.db, (trx) =>
        close(trx, d.outbox, now, { sessionIds: [row.sessionId] }),
      );
      let reason: SessionEndedReason;
      const closed = ended[0];
      if (closed) {
        reason = closed.reason;
      } else {
        // Another closer won the race (read the reason it wrote), or Admin undid the change.
        const stored = await d.db
          .selectFrom('sales.terminal_sessions')
          .select(['ended_at', 'ended_reason'])
          .where('id', '=', row.sessionId)
          .executeTakeFirst();
        if (stored?.ended_at === null && retries > 0) {
          return check(sessionHash, deviceHash, retries - 1);
        }
        reason = asReason(stored?.ended_reason ?? null);
      }
      return reason === 'device_revoked' ? { state: 'device_revoked' } : { state: 'ended', reason };
    }

    return {
      state: 'active',
      actor: {
        sessionId: row.sessionId,
        startedAt: row.startedAt,
        cashierId: row.cashierId,
        cashierCode: row.cashierCode,
        name: row.name,
        shortName: row.shortName,
        role: CashierRole.parse(row.role),
        terminalId: row.terminalId,
        terminalCode: row.terminalCode,
        terminalName: row.terminalName,
        terminalLocation: row.terminalLocation,
        deviceId: row.deviceId,
      },
    };
  }

  return { resolveDevice, check };
}

export type SessionValidator = ReturnType<typeof createSessionValidator>;
