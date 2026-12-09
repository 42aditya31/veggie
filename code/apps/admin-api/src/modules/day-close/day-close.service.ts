import type {
  ApproveDayCloseRequest,
  ApproveDayCloseResponse,
  DayCloseResponse,
  PaymentsSummaryResponse,
  ReopenDayCloseResponse,
  UpiReceiptsResponse,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate } from '@vp/domain';

import { DEFAULT_OPENING_FLOAT_PAISE, UPI_RECEIPTS_LIMIT } from '@/config/constants';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import {
  dayAlreadyClosed,
  dayCloseReasonRequired,
  dayNotClosed,
  fieldInvalid,
  notFound,
} from '@/shared/errors';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';

import { countedPaise, reasonLabel, toDayClose } from './day-close.mapper';
import type { DayCloseRepository } from './day-close.repository';

/** The UI never asks for a day after today. */
const LATER_THAN_TODAY = 'Refresh and try again.';

interface ModeMoney {
  sale: number;
  collect: number;
  refund: number;
}
const NONE: ModeMoney = { sale: 0, collect: 0, refund: 0 };
const net = (m: ModeMoney): number => m.sale + m.collect - m.refund;

/** Payments and day close (04 §C.8 #34–#38). */
export function createDayCloseService(d: {
  db: Database;
  repo: DayCloseRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  const today = (): string => businessDate(d.clock.now());

  /** The day's money per mode, all counters, and the udhaar paid in cash at the Admin. */
  async function money(db: Database, date: string) {
    const rows = await d.repo.modeTotals(db, date);
    const of = (mode: string): ModeMoney => rows.find((r) => r.mode === mode) ?? NONE;
    return {
      cash: of('cash'),
      upi: of('upi'),
      credit: of('credit'),
      udhaarCash: await d.repo.udhaarCash(db, date),
    };
  }

  /** Expected cash without the float (14 §4.5). */
  function expectedOf(m: Awaited<ReturnType<typeof money>>): DayCloseResponse['expected'] {
    return {
      cashSalesPaise: m.cash.sale,
      cashCollectsPaise: m.cash.collect,
      cashRefundsPaise: m.cash.refund,
      udhaarCashReceiptsPaise: m.udhaarCash,
      expectedExcludingFloatPaise: net(m.cash) + m.udhaarCash,
    };
  }

  return {
    /** #34: the Payments KPIs of a business date. */
    async summary(date: string | undefined): Promise<PaymentsSummaryResponse> {
      const day = date ?? today();
      const m = await money(d.db, day);
      const cashPaise = net(m.cash) + m.udhaarCash;
      const upiPaise = net(m.upi);
      return {
        businessDate: day,
        cashPaise,
        upiPaise,
        totalCollectedPaise: cashPaise + upiPaise,
        udhaarGivenPaise: m.credit.sale,
        udhaarCashReceivedPaise: m.udhaarCash,
        upiId: await d.repo.upiId(d.db),
      };
    },

    /** #35: UPI sales and collections of a business date, newest first. */
    async upiReceipts(date: string | undefined): Promise<UpiReceiptsResponse> {
      const day = date ?? today();
      const rows = await d.repo.upiReceipts(d.db, day, UPI_RECEIPTS_LIMIT);
      const totals = await d.repo.upiReceiptTotals(d.db, day);
      return {
        items: rows.map((r) => ({
          billNo: r.bill_no,
          at: r.created_at.toISOString(),
          amountPaise: r.amount_paise,
          direction: r.direction === 'collect' ? 'collect' : 'sale',
        })),
        summary: { count: totals.count, totalPaise: totals.total },
      };
    },

    /** #36: what to count against, and the stored close if any. */
    async get(date: string): Promise<DayCloseResponse> {
      if (date > today()) throw fieldInvalid('date', LATER_THAN_TODAY);
      const expected = expectedOf(await money(d.db, date));
      const previous = await d.repo.previousFloat(d.db, date);
      const row = await d.repo.find(d.db, date);
      return {
        businessDate: date,
        status: row === undefined ? 'open' : row.status === 'closed' ? 'closed' : 'reopened',
        expected,
        suggestedOpeningFloatPaise: previous ?? DEFAULT_OPENING_FLOAT_PAISE,
        close: row === undefined ? null : toDayClose(row),
        version: row === undefined ? null : row.updated_at.getTime(),
      };
    },

    /** #37: "Approve day close". The server works the figures out again; they are then frozen. */
    approve(actor: AdminActor, input: ApproveDayCloseRequest): Promise<ApproveDayCloseResponse> {
      const date = input.businessDate;
      if (date > today()) throw fieldInvalid('businessDate', LATER_THAN_TODAY);
      return inTransaction(d.db, async (trx): Promise<ApproveDayCloseResponse> => {
        const day = await d.repo.lock(trx, date);
        if (day?.status === 'closed') throw dayAlreadyClosed();
        const m = await money(trx, date);
        const expected = expectedOf(m);
        const expectedCashPaise = input.openingFloatPaise + expected.expectedExcludingFloatPaise;
        const counted = countedPaise(input.denominations);
        const differencePaise = counted - expectedCashPaise;
        if (differencePaise !== 0 && input.differenceReason === undefined) {
          throw dayCloseReasonRequired();
        }
        const figures = {
          openingFloatPaise: input.openingFloatPaise,
          expectedCashPaise,
          countedCashPaise: counted,
          denominations: input.denominations,
          differencePaise,
          differenceReason: reasonLabel(input.differenceReason),
          upiTotalPaise: net(m.upi),
          userId: actor.userId,
          at: d.clock.now(),
        };
        if (day === undefined) await d.repo.insert(trx, date, figures);
        else await d.repo.close(trx, day.id, figures);
        await d.outbox.insert(trx, {
          type: 'day_close.changed',
          entityType: 'day_close',
          entityId: date,
          actorId: actor.userId,
          payload: { businessDate: date, status: 'closed' },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'day_close.approve',
          entityType: 'day_close',
          entityId: date,
          ...(day === undefined ? {} : { before: { status: day.status } }),
          after: {
            status: 'closed',
            openingFloatPaise: figures.openingFloatPaise,
            expectedCashPaise,
            countedCashPaise: counted,
            differencePaise,
            differenceReason: input.differenceReason ?? null,
            upiTotalPaise: figures.upiTotalPaise,
          },
          requestId: actor.requestId,
        });
        const stored = await d.repo.find(trx, date);
        if (stored === undefined) throw notFound();
        return { ...toDayClose(stored), status: 'closed' };
      });
    },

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
