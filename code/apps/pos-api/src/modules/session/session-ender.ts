import { CashierUpdatedPayload, TerminalUpdatedPayload } from '@vp/api-core';
import type { Database } from '@vp/database';
import type { Logger } from '@vp/server-core';

import type { OutboxRepository } from '@/modules/outbox/outbox.repository';
import type { Clock } from '@/shared/clock';
import { inTransaction } from '@/shared/transaction';

import { type CloseScope, closeInvalidSessions } from './session-closer';

const PAGE = 200;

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
}) {
  let lastSeq: number | null = null;
  let running: Promise<void> | null = null;

  async function scopesFor(rows: Awaited<ReturnType<OutboxRepository['eventsAfter']>>) {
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
      const rows = await d.outbox.eventsAfter(d.db, lastSeq, PAGE);
      if (rows.length === 0) return;
      for (const scope of await scopesFor(rows)) {
        const now = d.clock.now();
        const ended = await inTransaction(d.db, (trx) =>
          closeInvalidSessions(trx, d.outbox, now, scope),
        );
        if (ended.length > 0)
          d.logger.info({ sessions: ended.length }, 'sessions ended by back office');
      }
      lastSeq = rows[rows.length - 1]?.seq ?? lastSeq;
      if (rows.length < PAGE) return;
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
