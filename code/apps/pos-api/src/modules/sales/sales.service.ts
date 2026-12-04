import type { Database } from '@vp/database';
import { businessDate, fyCode } from '@vp/domain';
import {
  type BillDetail,
  type CreateSaleRequest,
  type SaleResponse,
  Unit,
} from '@vp/pos-contracts';
import { sql } from 'kysely';

import { PRICE_CAPTURE_WINDOW_MS } from '@/config/constants';
import { loadBillDetail } from '@/modules/bills/bill-detail.repository';
import { billNameOf, upsertCustomer } from '@/modules/customers/customers.repository';
import type { NumberSeriesRepository } from '@/modules/numbering/number-series.repository';
import { saleText } from '@/modules/outbox/activity-text';
import type { OutboxRepository, PosEvent } from '@/modules/outbox/outbox.repository';
import { lockOwnSession } from '@/modules/session/session-lock';
import type { StockRepository } from '@/modules/stock/stock.repository';
import type { Actor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { idempotencyKeyReused, notFound, txnInvalid } from '@/shared/errors';
import { uniqueViolation } from '@/shared/pg-error-map';
import { inTransaction } from '@/shared/transaction';

import { buildSale, type SaleProduct } from './sale-builder';

/** Rolls the transaction back when a duplicate `txn` committed first (06 §C.7 step 3). */
class TxnReplay extends Error {
  constructor() {
    super('txn already saved');
  }
}

export interface SalesDeps {
  db: Database;
  outbox: OutboxRepository;
  series: NumberSeriesRepository;
  stock: StockRepository;
  clock: Clock;
}

/** `{terminal}-…`: a txn belongs to the counter whose code starts it (06 §C.7). */
const txnTerminal = (txn: string): string => txn.slice(0, 'POS-00'.length);

/** Complete a sale exactly once (06 §C.7) and find one by `txn` (#19). */
export function createSalesService(d: SalesDeps) {
  async function loadProducts(ids: readonly number[]): Promise<Map<number, SaleProduct>> {
    const rows = await d.db
      .selectFrom('catalog.products')
      .select([
        'id',
        'name',
        'name_hi',
        'unit',
        'price_paise',
        'track_stock',
        'available',
        'archived_at',
      ])
      .where('id', 'in', [...new Set(ids)])
      .execute();
    return new Map(
      rows.map((r) => [
        r.id,
        {
          id: r.id,
          name: r.name,
          nameHi: r.name_hi,
          unit: Unit.parse(r.unit),
          pricePaise: r.price_paise,
          trackStock: r.track_stock,
          available: r.available,
          archived: r.archived_at !== null,
        },
      ]),
    );
  }

  /**
   * F5: a captured price is accepted if it is the current price, was set within the last 30
   * minutes, or was in force when the window began (06 §C.7 step 4).
   */
  async function acceptedPrices(
    lines: CreateSaleRequest['lines'],
    now: Date,
  ): Promise<Set<string>> {
    const pairs = [
      ...new Map(
        lines.map((l) => [`${String(l.productId)}:${String(l.unitPricePaise)}`, l]),
      ).values(),
    ];
    const windowStart = new Date(now.getTime() - PRICE_CAPTURE_WINDOW_MS);
    const result = await sql<{ product_id: number; unit_price_paise: string; ok: boolean | null }>`
      select l.product_id, l.unit_price_paise::text,
             (p.price_paise = l.unit_price_paise)
          or exists (select 1 from catalog.price_history h
                      where h.product_id = l.product_id and h.price_paise = l.unit_price_paise
                        and h.created_at >= ${windowStart})
          or (select h.price_paise from catalog.price_history h
               where h.product_id = l.product_id and h.created_at < ${windowStart}
               order by h.created_at desc limit 1) = l.unit_price_paise as ok
        from unnest(${pairs.map((p) => p.productId)}::int[], ${pairs.map((p) => p.unitPricePaise)}::bigint[])
             as l(product_id, unit_price_paise)
        join catalog.products p on p.id = l.product_id`.execute(d.db);
    return new Set(
      result.rows
        .filter((r) => r.ok === true)
        .map((r) => `${String(r.product_id)}:${r.unit_price_paise}`),
    );
  }

  async function replay(txn: string, actor: Actor, now: Date): Promise<SaleResponse> {
    const row = await d.db
      .selectFrom('sales.bills')
      .select(['id', 'terminal_id'])
      .where('txn', '=', txn)
      .executeTakeFirst();
    if (!row) throw new Error('replayed bill not found');
    if (row.terminal_id !== actor.terminalId) throw idempotencyKeyReused();
    const bill = await loadBillDetail(d.db, { id: row.id });
    if (!bill) throw new Error('replayed bill not found');
    return { ...bill, replayed: true, nextBillNoPreview: await preview(now) };
  }

  const preview = (now: Date) => d.series.peek(d.db, 'VP-C', fyCode(businessDate(now)));

  return {
    async completeSale(
      input: CreateSaleRequest,
      actor: Actor,
    ): Promise<{ bill: SaleResponse; replayed: boolean }> {
      if (txnTerminal(input.txn) !== actor.terminalCode) throw txnInvalid();
      const now = d.clock.now();

      // Fast path: this txn was already saved.
      const existing = await d.db
        .selectFrom('sales.bills')
        .select('id')
        .where('txn', '=', input.txn)
        .executeTakeFirst();
      if (existing) return { bill: await replay(input.txn, actor, now), replayed: true };

      const day = businessDate(now);
      const products = await loadProducts(input.lines.map((l) => l.productId));
      const accepted = await acceptedPrices(input.lines, now);
      const plan = buildSale(input, products, (productId, price) =>
        accepted.has(`${String(productId)}:${String(price)}`),
      );

      try {
        const billId = await inTransaction(d.db, async (trx) => {
          await lockOwnSession(trx, actor.sessionId);
          const billNo = await d.series.allocate(trx, 'VP-C', fyCode(day));
          const raced = await trx
            .selectFrom('sales.bills')
            .select('id')
            .where('txn', '=', input.txn)
            .executeTakeFirst();
          if (raced) throw new TxnReplay();

          const stock = await d.stock.applyStockDeltas(trx, plan.stockDeltas, {
            type: 'sale',
            billNo,
            cashierId: actor.cashierId,
            now,
          });
          const customer = await upsertCustomer(trx, {
            mobile: input.customer.mobile,
            name: input.customer.name,
            now,
          });

          const bill = await trx
            .insertInto('sales.bills')
            .values({
              bill_no: billNo,
              txn: input.txn,
              terminal_id: actor.terminalId,
              cashier_id: actor.cashierId,
              session_id: actor.sessionId,
              customer_id: customer.id,
              customer_name_snapshot: billNameOf(customer),
              customer_mobile: input.customer.mobile,
              rev: 1,
              status: 'completed',
              subtotal_paise: plan.subtotalPaise,
              round_off_paise: plan.roundOffPaise,
              total_paise: plan.totalPaise,
              business_date: day,
              delivery: input.delivery,
              created_at: now,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          await trx
            .insertInto('sales.bill_lines')
            .values(
              plan.lines.map((l) => ({
                bill_id: bill.id,
                line_no: l.lineNo,
                product_id: l.productId,
                product_name_snapshot: l.name,
                product_name_hi_snapshot: l.nameHi,
                unit_snapshot: l.unit,
                unit_price_paise: l.unitPricePaise,
                qty_milli: l.qtyMilli,
                amount_paise: l.amountPaise,
                entry_mode: l.entryMode,
                valid_from_rev: 1,
              })),
            )
            .execute();
          await trx
            .insertInto('sales.bill_payments')
            .values(
              plan.payments.map((p) => ({
                bill_id: bill.id,
                rev: 1,
                direction: 'sale',
                mode: p.mode,
                amount_paise: p.amountPaise,
                tendered_paise: p.tenderedPaise,
                change_paise: p.changePaise,
                business_date: day,
                created_at: now,
              })),
            )
            .execute();

          const events: PosEvent[] = [
            {
              type: 'bill.completed',
              entityType: 'bill',
              entityId: billNo,
              cashierId: actor.cashierId,
              terminalId: actor.terminalId,
              payload: {
                billNo,
                terminalCode: actor.terminalCode,
                cashierCode: actor.cashierCode,
                totalPaise: plan.totalPaise,
                businessDate: day,
                modes: plan.payments.map((p) => p.mode),
              },
              activity: { type: 'sale', text: saleText(plan.totalPaise, actor.terminalCode) },
              createdAt: now,
            },
            ...(stock.length === 0
              ? []
              : [
                  {
                    type: 'stock.changed' as const,
                    entityType: 'bill',
                    entityId: billNo,
                    cashierId: actor.cashierId,
                    terminalId: actor.terminalId,
                    payload: {
                      reason: 'sale' as const,
                      ref: billNo,
                      productIds: stock.map((s) => s.productId),
                      mismatchRaised: stock.filter((s) => s.mismatchRaised).map((s) => s.productId),
                    },
                    createdAt: now,
                  },
                ]),
            {
              type: 'customer.updated',
              entityType: 'customer',
              entityId: String(customer.id),
              cashierId: actor.cashierId,
              terminalId: actor.terminalId,
              payload: { customerId: customer.id, change: customer.created ? 'created' : 'visit' },
              createdAt: now,
            },
          ];
          await d.outbox.insertEvents(trx, events);
          return bill.id;
        });
        const bill = await loadBillDetail(d.db, { id: billId });
        if (!bill) throw new Error('saved bill not found');
        return {
          bill: { ...bill, replayed: false, nextBillNoPreview: await preview(now) },
          replayed: false,
        };
      } catch (error) {
        if (error instanceof TxnReplay || uniqueViolation(error) === 'bills_txn_key') {
          return { bill: await replay(input.txn, actor, now), replayed: true };
        }
        throw error;
      }
    },

    /** #19: a sale of this counter by its `txn`, to resolve a lost response. */
    async findByTxn(txn: string, actor: Actor): Promise<BillDetail> {
      if (txnTerminal(txn) !== actor.terminalCode) throw notFound('Bill not found');
      const row = await d.db
        .selectFrom('sales.bills')
        .select('id')
        .where('txn', '=', txn)
        .where('terminal_id', '=', actor.terminalId)
        .executeTakeFirst();
      const bill = row ? await loadBillDetail(d.db, { id: row.id }) : null;
      if (!bill) throw notFound('Bill not found');
      return bill;
    },
  };
}

export type SalesService = ReturnType<typeof createSalesService>;
