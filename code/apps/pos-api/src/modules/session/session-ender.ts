import { CashierUpdatedPayload, TerminalUpdatedPayload } from '@vp/api-core';
import type { Database } from '@vp/database';
import type { Logger } from '@vp/server-core';

import type { AppEventRow, OutboxRepository } from '@/modules/outbox/outbox.repository';
import type { Clock } from '@/shared/clock';
import { inTransaction } from '@/shared/transaction';

import { type CloseScope, closeInvalidSessions } from './session-closer';

const PAGE = 200;

/** How long a missing sequence number is waited for, as in the event hub (`SseHub` gapWaitMs). */
export const GAP_WAIT_MS = 2_000;

/** Whether an event unpairs a device: Admin's device reset, or a new pairing on the counter. */
export function unpairsDevices(row: { type: string; payload: unknown }): boolean {
  if (row.type === 'terminal_device.paired') return true;
  if (row.type !== 'terminal.updated') return false;
  const payload = TerminalUpdatedPayload.safeParse(row.payload);
  return payload.success && payload.data.changes.includes('device_epoch');
}

/**
 * The rows up to the first sequence number that is missing but may still commit (review PR #2,
 * F-03). Sequence numbers are taken in insert order but committed in any order, so an Admin event
 * can appear after a later POS one; skipping it would lose its moment-in-time effect (A11). A
 * number missing for `GAP_WAIT_MS` belongs to a rolled-back transaction and is given up on. The
 * 5 s poll and every NOTIFY look again.
 */
export function beforeOpenGap<Row extends { seq: number }>(
  from: number,
  rows: readonly Row[],
  gaps: Map<number, number>,
  nowMs: number,
): readonly Row[] {
  let expected = from + 1;
  for (const [index, row] of rows.entries()) {
    for (let seq = expected; seq < row.seq; seq += 1) {
      const since = gaps.get(seq) ?? nowMs;
      gaps.set(seq, since);
      if (nowMs - since < GAP_WAIT_MS) return rows.slice(0, index);
    }
    for (let seq = expected; seq <= row.seq; seq += 1) gaps.delete(seq);
    expected = row.seq + 1;
  }
  return rows;
}

/**
 * The event-driven session ender (06 §B.8): reads the outbox after its last sequence and, for
 * every Admin `terminal.updated` / `cashier.updated`, ends the sessions those controls no longer
 * allow. An assignment also ends the assigned cashier's session on any other counter ([Confirmed]
 * A11). State-based and idempotent, so a missed or repeated event does no harm; the safety sweep
 * and the per-request validator catch anything left.
 */
export function createSessionEnder(d: {
  db: Database;
  outbox: OutboxRepository;
  clock: Clock;
  logger: Logger;
  /**
   * A device was unpaired (Admin bumped `device_epoch`, or a new pairing revoked the counter's
   * earlier browser): close its live streams now, not at the next 30 s check (06 §B.8, review
   * PR #2 F-06).
   */
  onDevicesChanged?: () => void;
}) {
  let lastSeq: number | null = null;
  let running: Promise<void> | null = null;
  /** Missing sequence numbers, with when each was first seen missing (clock ms). */
  const gaps = new Map<number, number>();

  async function scopesFor(rows: readonly AppEventRow[]) {
    const scopes: CloseScope[] = [];
    let general = false;
    for (const row of rows) {
      if (row.type === 'cashier.updated' && CashierUpdatedPayload.safeParse(row.payload).success) {
        general = true;
      }
      if (row.type !== 'terminal.updated') continue;
      const payload = TerminalUpdatedPayload.safeParse(row.payload);
      if (!payload.success) continue;
      general = true;
      const assignedCode = payload.data.assignedCashierCode;
      if (!payload.data.changes.includes('assigned_cashier') || assignedCode === null) continue;
      const ids = await d.db
        .selectFrom('staff.terminals as t')
        .crossJoin('staff.cashiers as c')
        .select(['t.id as terminalId', 'c.id as cashierId'])
        .where('t.code', '=', payload.data.terminalCode)
        .where('c.code', '=', assignedCode)
        .executeTakeFirst();
      if (ids) scopes.push({ assigned: ids });
    }
    if (general && scopes.length === 0) scopes.push({});
    return scopes;
  }

  async function drain(): Promise<void> {
    lastSeq ??= await d.outbox.latestSeq(d.db);
    for (;;) {
      const loaded = await d.outbox.eventsAfter(d.db, lastSeq, PAGE);
      const rows: readonly AppEventRow[] = beforeOpenGap(
        lastSeq,
        loaded,
        gaps,
        d.clock.now().getTime(),
      );
      if (rows.length === 0) return;
      if (rows.some(unpairsDevices)) d.onDevicesChanged?.();
      for (const scope of await scopesFor(rows)) {
        const now = d.clock.now();
        const ended = await inTransaction(d.db, (trx) =>
          closeInvalidSessions(trx, d.outbox, now, scope),
        );
        if (ended.length > 0)
          d.logger.info({ sessions: ended.length }, 'sessions ended by back office');
      }
      lastSeq = rows[rows.length - 1]?.seq ?? lastSeq;
      if (rows.length < loaded.length || loaded.length < PAGE) return;
    }
  }

  return {
    /** Called on every NOTIFY and by the 5 s poll; calls overlapping a run join it. */
    poll(): Promise<void> {
      running ??= drain().finally(() => {
        running = null;
      });
      return running;
    },
  };
}

export type SessionEnder = ReturnType<typeof createSessionEnder>;
