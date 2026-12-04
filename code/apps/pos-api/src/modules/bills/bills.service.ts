import type { Database, DB } from '@vp/database';
import {
  type BillDetail,
  type BillListQuery,
  type BillListResponse,
  BillStatus,
  PaymentMode,
  type ReprintResponse,
  type SetBillCustomerRequest,
} from '@vp/pos-contracts';
import { type ExpressionBuilder, sql } from 'kysely';
import { z } from 'zod';

import { billNameOf, upsertCustomer } from '@/modules/customers/customers.repository';
import type { OutboxRepository } from '@/modules/outbox/outbox.repository';
import type { Actor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { billHasCustomer, billNotFound, fieldInvalid } from '@/shared/errors';
import { inTransaction } from '@/shared/transaction';

import { loadBillDetail } from './bill-detail.repository';

type BillsEb = ExpressionBuilder<DB & { b: DB['sales.bills'] }, 'b'>;

const CursorSchema = z.object({ k: z.tuple([z.iso.datetime(), z.number().int().positive()]) });
const CURSOR_MESSAGE = 'This list changed. Reload it.';

export function encodeCursor(createdAt: Date, id: number): string {
  return Buffer.from(JSON.stringify({ k: [createdAt.toISOString(), id] })).toString('base64url');
}

export function decodeCursor(cursor: string): { createdAt: Date; id: number } {
  try {
    const parsed = CursorSchema.parse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
    );
    return { createdAt: new Date(parsed.k[0]), id: parsed.k[1] };
  } catch {
    throw fieldInvalid('cursor', CURSOR_MESSAGE);
  }
}

/** `q` as a LIKE pattern: `\`, `%` and `_` are literal (06 §C.9, §F.5). */
export const likePattern = (q: string): string => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Bill history and detail (06 §C.9), set customer (§C.8, dormant in v1), reprint (§C.10). */
export function createBillsService(d: { db: Database; outbox: OutboxRepository; clock: Clock }) {
  /** A plain function, not a method, so callers may pass it around unbound (review F-13). */
  async function detail(billNo: string): Promise<BillDetail> {
    const bill = await loadBillDetail(d.db, { billNo });
    if (!bill) throw billNotFound();
    return bill;
  }

  /** Scope, status and dates: what both the page and the summary filter on. */
  function filters(query: BillListQuery, actor: Actor, withSearch: boolean) {
    return (eb: BillsEb) => {
      const parts = [];
      if (query.scope === 'mine') parts.push(eb('b.cashier_id', '=', actor.cashierId));
      if (query.scope === 'counter') parts.push(eb('b.terminal_id', '=', actor.terminalId));
      if (query.status && query.status.length > 0) parts.push(eb('b.status', 'in', query.status));
      if (query.from) parts.push(eb('b.business_date', '>=', query.from));
      if (query.to) parts.push(eb('b.business_date', '<=', query.to));
      if (withSearch && query.q) {
        const pattern = likePattern(query.q);
        parts.push(
          eb.or([
            sql<boolean>`b.bill_no ilike ${pattern} escape '\\'`,
            sql<boolean>`b.customer_name_snapshot ilike ${pattern} escape '\\'`,
            sql<boolean>`exists (select 1 from sales.bill_lines l
                                  where l.bill_id = b.id
                                    and l.product_name_snapshot ilike ${pattern} escape '\\')`,
          ]),
        );
      }
      return eb.and(parts);
    };
  }

  return {
    async list(query: BillListQuery, actor: Actor): Promise<BillListResponse> {
      const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
      let page = d.db
        .selectFrom('sales.bills as b')
        .innerJoin('staff.terminals as t', 't.id', 'b.terminal_id')
        .innerJoin('staff.cashiers as c', 'c.id', 'b.cashier_id')
        .select([
          'b.id',
          'b.bill_no',
          'b.status',
          'b.rev',
          'b.created_at',
          'b.business_date',
          'b.customer_name_snapshot',
          'b.customer_mobile',
          'b.total_paise',
          'c.code as cashierCode',
          'c.short_name as cashierShort',
          't.code as terminalCode',
          't.name as terminalName',
        ])
        .select((eb) => [
          eb
            .selectFrom('sales.bill_lines as l')
            .select(eb.fn.countAll<string>().as('n'))
            .whereRef('l.bill_id', '=', 'b.id')
            .where('l.valid_to_rev', 'is', null)
            .as('itemCount'),
        ])
        .where(filters(query, actor, true))
        .orderBy('b.created_at', 'desc')
        .orderBy('b.id', 'desc')
        .limit(query.limit + 1);
      if (after) {
        page = page.where((eb) =>
          eb.or([
            eb('b.created_at', '<', after.createdAt),
            eb.and([eb('b.created_at', '=', after.createdAt), eb('b.id', '<', after.id)]),
          ]),
        );
      }
      const rows = await page.execute();
      const items = rows.slice(0, query.limit);
      const last = items[items.length - 1];

      const ids = items.map((r) => r.id);
      const nets =
        ids.length === 0
          ? []
          : await d.db
              .selectFrom('sales.bill_payments')
              .select(['bill_id', 'mode'])
              .select(
                sql<string>`sum(case when direction = 'refund' then -amount_paise else amount_paise end)`.as(
                  'net',
                ),
              )
              .where('bill_id', 'in', ids)
              .groupBy(['bill_id', 'mode'])
              .execute();

      const summary = await d.db
        .selectFrom('sales.bills as b')
        .select([
          sql<string>`count(*) filter (where b.status <> 'voided')`.as('count'),
          sql<string>`coalesce(sum(b.total_paise) filter (where b.status <> 'voided'), 0)`.as(
            'total',
          ),
        ])
        .where(filters(query, actor, true))
        .executeTakeFirstOrThrow();
      // Scope counts ignore the search and the scope itself ([Confirmed] "counts ignore search").
      const counts = await d.db
        .selectFrom('sales.bills as b')
        .select([
          sql<string>`count(*) filter (where b.cashier_id = ${actor.cashierId})`.as('mine'),
          sql<string>`count(*) filter (where b.terminal_id = ${actor.terminalId})`.as('counter'),
          sql<string>`count(*)`.as('all'),
        ])
        .where(filters({ ...query, scope: 'all' }, actor, false))
        .executeTakeFirstOrThrow();

      return {
        items: items.map((r) => ({
          billNo: r.bill_no,
          status: BillStatus.parse(r.status),
          rev: r.rev,
          createdAt: r.created_at.toISOString(),
          businessDate: r.business_date,
          cashier: { code: r.cashierCode, shortName: r.cashierShort },
          terminal: { code: r.terminalCode, name: r.terminalName },
          customerName: r.customer_name_snapshot,
          customerMobile: r.customer_mobile,
          itemCount: Number(r.itemCount ?? 0),
          paymentModes: nets
            .filter((n) => n.bill_id === r.id && Number(n.net) > 0)
            .map((n) => PaymentMode.parse(n.mode)),
          totalPaise: r.total_paise,
        })),
        nextCursor:
          rows.length > query.limit && last ? encodeCursor(last.created_at, last.id) : null,
        summary: { count: Number(summary.count), totalPaise: Number(summary.total) },
        scopeCounts: {
          mine: Number(counts.mine),
          counter: Number(counts.counter),
          all: Number(counts.all),
        },
      };
    },

    detail,

    /** Dormant in v1 (WhatsApp excluded); never overwrites a mobile (PB-OQ-7). */
    async setCustomer(
      billNo: string,
      input: SetBillCustomerRequest,
      actor: Actor,
    ): Promise<BillDetail> {
      const now = d.clock.now();
      await inTransaction(d.db, async (trx) => {
        const bill = await trx
          .selectFrom('sales.bills')
          .select(['id', 'customer_mobile', 'customer_name_snapshot'])
          .where('bill_no', '=', billNo)
          .forUpdate()
          .executeTakeFirst();
        if (!bill) throw billNotFound();
        if (bill.customer_mobile !== null) throw billHasCustomer();
        const customer = await upsertCustomer(trx, { mobile: input.mobile, name: input.name, now });
        const realName = billNameOf(customer);
        await trx
          .updateTable('sales.bills')
          .set({
            customer_id: customer.id,
            customer_mobile: input.mobile,
            customer_name_snapshot:
              bill.customer_name_snapshot === 'Walk-in' && realName !== 'Walk-in'
                ? realName
                : bill.customer_name_snapshot,
            updated_at: now,
          })
          .where('id', '=', bill.id)
          .execute();
        await d.outbox.insertEvents(trx, [
          {
            type: 'bill.customer_set',
            entityType: 'bill',
            entityId: billNo,
            cashierId: actor.cashierId,
            terminalId: actor.terminalId,
            payload: { billNo, customerId: customer.id },
            createdAt: now,
          },
          {
            type: 'customer.updated',
            entityType: 'customer',
            entityId: String(customer.id),
            cashierId: actor.cashierId,
            terminalId: actor.terminalId,
            payload: { customerId: customer.id, change: customer.created ? 'created' : 'visit' },
            createdAt: now,
          },
        ]);
      });
      return detail(billNo);
    },

    /** A DUPLICATE reprint, recorded in the audit log (OD-38); no event. */
    async reprint(billNo: string, actor: Actor, requestId: string): Promise<ReprintResponse> {
      const bill = await detail(billNo);
      const now = d.clock.now();
      await d.db
        .insertInto('platform.audit_log')
        .values({
          actor_type: 'cashier',
          actor_id: actor.cashierId,
          action: 'bill.reprint',
          entity_type: 'bill',
          entity_id: billNo,
          after: JSON.stringify({ terminalCode: actor.terminalCode, rev: bill.rev }),
          request_id: requestId,
          created_at: now,
        })
        .execute();
      return { bill, duplicate: true, reprintedAt: now.toISOString() };
    },
  };
}

export type BillsService = ReturnType<typeof createBillsService>;
