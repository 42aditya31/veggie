import type {
  CountStockRequest,
  CountStockResponse,
  MismatchesResponse,
  ReceiveStockRequest,
  ReceiveStockResponse,
  RecordWastageRequest,
  RecordWastageResponse,
  StockOverviewResponse,
  WastageQuery,
  WastageResponse,
} from '@vp/admin-contracts';
import { ProductUnit, WastageReason } from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate, costOfQtyPaise } from '@vp/domain';

import { LOW_STOCK_MILLI } from '@/config/constants';
import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { notFound, productArchived, productNotTracked } from '@/shared/errors';
import { can } from '@/shared/permissions';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';

import type { StockRepository } from './stock.repository';

const REASON_LABELS = {
  spoiled: 'Spoiled',
  damaged: 'Damaged',
  free_sample: 'Free sample',
  count_correction: 'Count correction',
  self_use: 'Self use',
} as const satisfies Record<WastageReason, string>;
const REASON_BY_LABEL = new Map<string, WastageReason>(
  Object.entries(REASON_LABELS).map(([code, label]) => [label, WastageReason.parse(code)]),
);

type LockedStock = NonNullable<Awaited<ReturnType<StockRepository['lockStock']>>>;

/** Stock, wastage and counting (04 §C.5): every change is a movement under the level's lock. */
export function createStockService(d: {
  db: Database;
  repo: StockRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  const today = (): string => businessDate(d.clock.now());

  /** The level locked for a change: known and listed; tracked when the change needs it. */
  async function lock(trx: Database, productId: number, mustTrack: boolean): Promise<LockedStock> {
    const stock = await d.repo.lockStock(trx, productId);
    if (!stock) throw notFound();
    if (stock.archived_at !== null) throw productArchived();
    if (mustTrack && !stock.track_stock) throw productNotTracked();
    return stock;
  }

  async function recordChange(
    trx: Database,
    actor: AdminActor,
    stock: LockedStock,
    reason: 'receive' | 'wastage' | 'count_correction',
    text: string,
    audit: { action: string; after: object },
  ): Promise<void> {
    await d.outbox.insert(trx, {
      type: 'stock.changed',
      entityType: 'product',
      entityId: String(stock.id),
      actorId: actor.userId,
      payload: { productIds: [stock.id], reason },
      activity: { type: 'stock', text },
    });
    await d.audit.insert(trx, {
      actorType: 'admin_user',
      actorId: actor.userId,
      entityType: 'product',
      entityId: String(stock.id),
      requestId: actor.requestId,
      before: { onHandMilli: stock.on_hand_milli, mismatch: stock.mismatch },
      ...audit,
    });
  }

  return {
    /** #20: the Overview KPIs and the tracked products. */
    async overview(actor: AdminActor): Promise<StockOverviewResponse> {
      const tracked = await d.repo.tracked(d.db);
      const mismatched = await d.repo.mismatched(d.db);
      const wastage = await d.repo.wastageTotals(d.db, today());
      const low = tracked.filter((p) => p.on_hand_milli <= LOW_STOCK_MILLI);
      const showCost = can(actor, 'finance:view_cost_profit');
      return {
        kpis: {
          ...(showCost
            ? {
                // Negative stock counts as none [Confirmed].
                stockValueAtCostPaise: tracked.reduce(
                  (sum, p) => sum + costOfQtyPaise(p.cost_paise, Math.max(0, p.on_hand_milli)),
                  0,
                ),
              }
            : {}),
          trackedCount: tracked.length,
          runningLow: { count: low.length, names: low.map((p) => p.name) },
          wastageToday: {
            ...(showCost ? { costPaise: wastage.cost_paise } : {}),
            entries: wastage.entries,
          },
          mismatchCount: mismatched.length,
        },
        items: tracked.map((p) => ({
          productId: p.id,
          name: p.name,
          nameHi: p.name_hi,
          unit: ProductUnit.parse(p.unit),
          icon: p.icon,
          onHandMilli: p.on_hand_milli,
          mismatch: p.mismatch,
        })),
      };
    },

    /** #21: goods received for one tracked product. */
    receive(actor: AdminActor, input: ReceiveStockRequest): Promise<ReceiveStockResponse> {
      return inTransaction(d.db, async (trx): Promise<ReceiveStockResponse> => {
        const stock = await lock(trx, input.productId, true);
        const onHandMilli = stock.on_hand_milli + input.qtyMilli;
        const movement = await d.repo.insertMovement(trx, {
          product_id: stock.id,
          type: 'receive',
          delta_milli: input.qtyMilli,
          ref_type: null,
          actor_id: actor.userId,
        });
        await d.repo.setOnHand(trx, stock.id, onHandMilli);
        await recordChange(
          trx,
          actor,
          stock,
          'receive',
          activityText.stockAdded(stock.name, input.qtyMilli),
          { action: 'stock.receive', after: { qtyMilli: input.qtyMilli, onHandMilli } },
        );
        return {
          movementId: movement.id,
          product: { id: stock.id, onHandMilli, mismatch: stock.mismatch },
        };
      });
    },

    /** #22: wastage of any product at its current cost; it may push the stock below zero. */
    recordWastage(actor: AdminActor, input: RecordWastageRequest): Promise<RecordWastageResponse> {
      return inTransaction(d.db, async (trx): Promise<RecordWastageResponse> => {
        const stock = await lock(trx, input.productId, false);
        const onHandMilli = stock.on_hand_milli - input.qtyMilli;
        const costPaise = costOfQtyPaise(stock.cost_paise, input.qtyMilli);
        const movement = await d.repo.insertMovement(trx, {
          product_id: stock.id,
          type: 'wastage',
          delta_milli: -input.qtyMilli,
          ref_type: null,
          actor_id: actor.userId,
        });
        await d.repo.setOnHand(trx, stock.id, onHandMilli);
        const wastage = await d.repo.insertWastage(trx, {
          product_id: stock.id,
          qty_milli: input.qtyMilli,
          reason: REASON_LABELS[input.reason],
          cost_paise: costPaise,
          movement_id: movement.id,
          business_date: today(),
          created_by_user_id: actor.userId,
        });
        await recordChange(
          trx,
          actor,
          stock,
          'wastage',
          activityText.wastageRecorded(stock.name, input.qtyMilli, REASON_LABELS[input.reason]),
          {
            action: 'stock.wastage',
            after: { qtyMilli: input.qtyMilli, reason: input.reason, costPaise, onHandMilli },
          },
        );
        return {
          wastageId: wastage.id,
          ...(can(actor, 'finance:view_cost_profit') ? { costPaise } : {}),
          product: { id: stock.id, onHandMilli: stock.track_stock ? onHandMilli : null },
        };
      });
    },

    /** #23: one day's wastage (default today), newest first; costs for the owner only (F-15). */
    async wastage(actor: AdminActor, query: WastageQuery): Promise<WastageResponse> {
      const showCost = can(actor, 'finance:view_cost_profit');
      const date = query.date ?? today();
      const before = query.cursor === undefined ? null : Number(query.cursor);
      const rows = await d.repo.wastagePage(d.db, date, before, query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      const totals = await d.repo.wastageTotals(d.db, date);
      return {
        items: page.map((row) => ({
          id: row.id,
          productId: row.product_id,
          productName: row.product_name,
          unit: ProductUnit.parse(row.unit),
          qtyMilli: row.qty_milli,
          reason: WastageReason.parse(REASON_BY_LABEL.get(row.reason)),
          ...(showCost ? { costPaise: row.cost_paise } : {}),
          createdAt: row.created_at.toISOString(),
          createdBy: { id: row.user_id, name: row.user_name },
        })),
        summary: {
          ...(showCost ? { totalCostPaise: totals.cost_paise } : {}),
          entries: totals.entries,
        },
        nextCursor: rows.length > query.limit && last ? String(last.id) : null,
      };
    },

    /** #24: products the counter sold past their stock. */
    async mismatches(): Promise<MismatchesResponse> {
      const rows = await d.repo.mismatched(d.db);
      return {
        items: rows.map((row) => ({
          productId: row.id,
          name: row.name,
          unit: ProductUnit.parse(row.unit),
          onHandMilli: row.on_hand_milli,
          mismatchSince: row.mismatch_since === null ? null : businessDate(row.mismatch_since),
        })),
      };
    },

    /** #25: "Count & correct": the shelf count becomes the stock and clears the flag. */
    count(actor: AdminActor, input: CountStockRequest): Promise<CountStockResponse> {
      return inTransaction(d.db, async (trx): Promise<CountStockResponse> => {
        const stock = await lock(trx, input.productId, true);
        const deltaMilli = input.countedMilli - stock.on_hand_milli;
        const movement =
          deltaMilli === 0
            ? null
            : await d.repo.insertMovement(trx, {
                product_id: stock.id,
                type: 'count_correction',
                delta_milli: deltaMilli,
                ref_type: null,
                actor_id: actor.userId,
              });
        await d.repo.setOnHand(trx, stock.id, input.countedMilli, true);
        const count = await d.repo.insertCount(trx, {
          product_id: stock.id,
          counted_milli: input.countedMilli,
          previous_milli: stock.on_hand_milli,
          movement_id: movement?.id ?? null,
          cleared_mismatch: stock.mismatch,
          created_by_user_id: actor.userId,
        });
        await recordChange(
          trx,
          actor,
          stock,
          'count_correction',
          activityText.stockCounted(stock.name),
          {
            action: 'stock.count',
            after: {
              countedMilli: input.countedMilli,
              deltaMilli,
              clearedMismatch: stock.mismatch,
            },
          },
        );
        return {
          countId: count.id,
          previousMilli: stock.on_hand_milli,
          countedMilli: input.countedMilli,
          deltaMilli,
          product: { id: stock.id, onHandMilli: input.countedMilli, mismatch: false },
        };
      });
    },
  };
}

export type StockService = ReturnType<typeof createStockService>;
