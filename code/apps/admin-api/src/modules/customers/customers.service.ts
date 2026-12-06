import type {
  CustomerBillsQuery,
  CustomerBillsResponse,
  CustomerDetailResponse,
  CustomerLedgerResponse,
  CustomersQuery,
  CustomersResponse,
  ReceiveUdhaarResponse,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate, fyCode, normaliseMobile } from '@vp/domain';
import { z } from 'zod';

import { LEDGER_ROWS_LIMIT, UDHAAR_RECEIPT_PAD } from '@/config/constants';
import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { decodeCursor, encodeCursor } from '@/shared/cursor';
import { notFound, udhaarAmountInvalid } from '@/shared/errors';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { NumberSeriesRepository } from '@/shared/repositories/number-series.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';

import { billStatus, entryType, modesOf, toCustomerRow } from './customers.mapper';
import type { CustomerFilter, CustomersRepository } from './customers.repository';

const DirectoryCursor = z.object({
  s: z.enum(['-lastSeenAt', '-udhaarDue', 'name']),
  v: z.union([z.string(), z.number()]),
  i: z.number().int().positive(),
});
const BillCursor = z.object({ t: z.iso.datetime(), i: z.number().int().positive() });

/** 3 or more digits look in the mobile (its last 10 digits), anything else in the name. */
function searchOf(q: string | undefined): CustomerFilter['search'] {
  if (q === undefined || q === '') return null;
  const digits = q.replace(/\D/g, '');
  return digits.length >= 3 ? { mobile: normaliseMobile(digits) } : { name: q };
}

/** Customers (04 §C.6): the directory and drawer (#26–#29) and udhaar payments (#30). */
export function createCustomersService(d: {
  db: Database;
  repo: CustomersRepository;
  series: NumberSeriesRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  return {
    /** #26: a page in the chosen order; the summary covers every customer. */
    async list(query: CustomersQuery): Promise<CustomersResponse> {
      const filter = { search: searchOf(query.q), udhaarOnly: query.filter === 'udhaar' };
      const cursor =
        query.cursor === undefined ? null : decodeCursor(DirectoryCursor, query.cursor);
      // A cursor of another order starts again from the top.
      const after =
        cursor?.s === query.sort ? { sort: query.sort, value: cursor.v, id: cursor.i } : null;
      const rows = await d.repo.page(d.db, filter, query.sort, after, query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      const sortValue = (row: NonNullable<typeof last>): string | number =>
        query.sort === '-lastSeenAt'
          ? row.last_seen_at.toISOString()
          : query.sort === '-udhaarDue'
            ? row.udhaar_due_paise
            : row.name.toLowerCase();
      const s = await d.repo.summary(d.db);
      return {
        items: page.map(toCustomerRow),
        nextCursor:
          rows.length > query.limit && last !== undefined
            ? encodeCursor({ s: query.sort, v: sortValue(last), i: last.id })
            : null,
        summary: {
          allCount: s.all_count,
          udhaarCount: s.udhaar_count,
          udhaarOutstandingPaise: s.outstanding,
        },
      };
    },

    /** #27: the drawer header and stats. */
    async get(id: number): Promise<CustomerDetailResponse> {
      const found = await d.repo.find(d.db, id);
      if (found === undefined) throw notFound();
      const { has_ledger: hasLedger, ...record } = found;
      const row = toCustomerRow(record);
      return {
        ...row,
        stats: {
          lifetimeSpendPaise: row.lifetimeSpendPaise,
          udhaarDuePaise: row.udhaarDuePaise,
          visits: row.visits,
          averageBillPaise: Math.round(row.lifetimeSpendPaise / Math.max(1, row.visits)),
        },
        hasLedger,
      };
    },

    /** #28: oldest first, the newest 1 000 rows at most, balances over the whole history. */
    async ledger(id: number): Promise<CustomerLedgerResponse> {
      const found = await d.repo.find(d.db, id);
      if (found === undefined) throw notFound();
      const rows = await d.repo.ledger(d.db, id, LEDGER_ROWS_LIMIT);
      return {
        items: rows.reverse().map((r) => ({
          id: r.id,
          businessDate: r.business_date,
          entryType: entryType(r.entry_type),
          description: r.description,
          amountPaise: r.amount_paise,
          runningBalancePaise: r.running_paise,
          billNo: r.bill_no,
          receiptCode: r.receipt_code,
        })),
        limitPaise: found.udhaar_limit_paise,
        duePaise: found.udhaar_due_paise,
      };
    },

    /** #29: the customer's bills, newest first. */
    async bills(id: number, query: CustomerBillsQuery): Promise<CustomerBillsResponse> {
      if (!(await d.repo.exists(d.db, id))) throw notFound();
      const cursor = query.cursor === undefined ? null : decodeCursor(BillCursor, query.cursor);
      const after = cursor === null ? null : { createdAt: new Date(cursor.t), id: cursor.i };
      const rows = await d.repo.bills(d.db, id, after, query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: page.map((r) => ({
          billNo: r.bill_no,
          createdAt: r.created_at.toISOString(),
          totalPaise: r.total_paise,
          status: billStatus(r.status),
          modes: modesOf(r.modes),
        })),
        nextCursor:
          rows.length > query.limit && last !== undefined
            ? encodeCursor({ t: last.created_at.toISOString(), i: last.id })
            : null,
      };
    },

    /**
     * #30: the customer pays part of their debt. The receipt number is taken first (14 §6 lock
     * order), then the customer is locked. Paying more than the debt takes just the debt.
     */
    receiveUdhaarPayment(
      actor: AdminActor,
      customerId: number,
      requestedPaise: number,
    ): Promise<ReceiveUdhaarResponse> {
      const today = businessDate(d.clock.now());
      const year = fyCode(today);
      return inTransaction(d.db, async (trx): Promise<ReceiveUdhaarResponse> => {
        await d.series.ensure(trx, 'VP-P', year, UDHAAR_RECEIPT_PAD);
        const code = await d.series.allocate(trx, 'VP-P', year);
        const customer = await d.repo.lockById(trx, customerId);
        if (!customer) throw notFound();
        const amountPaise = Math.min(requestedPaise, customer.udhaar_due_paise);
        if (amountPaise <= 0) throw udhaarAmountInvalid();
        const ledger = await d.repo.insertLedgerPayment(trx, {
          customerId,
          amountPaise: -amountPaise,
          description: `Payment received ${code}`,
          businessDate: today,
          actorId: actor.userId,
        });
        await d.repo.insertReceipt(trx, {
          code,
          customerId,
          amountPaise,
          businessDate: today,
          receivedByUserId: actor.userId,
          ledgerEntryId: ledger.id,
        });
        const udhaarDuePaise = await d.repo.decrementDue(trx, customerId, amountPaise);
        const entity = { entityType: 'customer', entityId: String(customerId) };
        await d.outbox.insert(trx, {
          type: 'customer.updated',
          ...entity,
          actorId: actor.userId,
          payload: { customerId, change: 'udhaar_payment', receiptCode: code },
          activity: { type: 'sale', text: activityText.udhaarReceived(amountPaise) },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'customer.udhaar_payment',
          ...entity,
          before: { udhaarDuePaise: customer.udhaar_due_paise },
          after: { udhaarDuePaise, receiptCode: code, amountPaise },
          requestId: actor.requestId,
        });
        return {
          receipt: { code, amountPaise, businessDate: today, mode: 'cash' },
          customer: { id: customerId, udhaarDuePaise },
        };
      });
    },
  };
}

export type CustomersService = ReturnType<typeof createCustomersService>;
