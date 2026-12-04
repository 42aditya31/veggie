import type { ReopenDayCloseResponse } from '@vp/admin-contracts';
import type { Database } from '@vp/database';

import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { dayNotClosed, notFound } from '@/shared/errors';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';

import type { DayCloseRepository } from './day-close.repository';

/** Day close (04 §C.8). So far #38; counting and closing come with the POS payments. */
export function createDayCloseService(d: {
  db: Database;
  repo: DayCloseRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  return {
    /** #38: the owner reopens a closed day; its counts stay as history. */
    reopen(
      actor: AdminActor,
      date: string,
      reason: string | undefined,
    ): Promise<ReopenDayCloseResponse> {
      return inTransaction(d.db, async (trx): Promise<ReopenDayCloseResponse> => {
        const day = await d.repo.lock(trx, date);
        if (!day) throw notFound();
        if (day.status !== 'closed') throw dayNotClosed();
        const at = d.clock.now();
        const note = reason === undefined || reason === '' ? null : reason;
        await d.repo.reopen(trx, day.id, { userId: actor.userId, at, reason: note });
        await d.outbox.insert(trx, {
          type: 'day_close.changed',
          entityType: 'day_close',
          entityId: date,
          actorId: actor.userId,
          payload: { businessDate: date, status: 'reopened' },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'day_close.reopen',
          entityType: 'day_close',
          entityId: date,
          before: { status: 'closed' },
          after: { status: 'reopened', reason: note },
          requestId: actor.requestId,
        });
        return {
          businessDate: date,
          status: 'reopened',
          reopenedBy: { id: actor.userId, name: actor.name },
          reopenedAt: at.toISOString(),
        };
      });
    },
  };
}

export type DayCloseService = ReturnType<typeof createDayCloseService>;
