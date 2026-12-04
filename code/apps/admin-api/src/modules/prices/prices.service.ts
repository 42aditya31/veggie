import type {
  DailyCostsPreviewResponse,
  DailyCostsRequest,
  DailyCostsResponse,
  PricesQuery,
  PricesResponse,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate, isBigCostChange, priceFromCost } from '@vp/domain';

import { activityText } from '@/shared/activity-text';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { notFound, priceAboveMrp, productArchived, productTracked } from '@/shared/errors';
import { can } from '@/shared/permissions';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import type { OutboxRepository } from '@/shared/repositories/outbox.repository';
import { inTransaction } from '@/shared/transaction';
import { versionOf } from '@/shared/version';

import { isUpdatedToday, toPriceRow } from './prices.mapper';
import type { PricesRepository } from './prices.repository';

type PricedProduct = Awaited<ReturnType<PricesRepository['products']>>[number];

/** Daily costs, prices and availability of loose items (04 §C.3). */
export function createPricesService(d: {
  db: Database;
  repo: PricesRepository;
  outbox: OutboxRepository;
  audit: AuditRepository;
  clock: Clock;
}) {
  const today = (): string => businessDate(d.clock.now());

  /** Each entered cost against its product: counted or not, the new price, the warnings. */
  function assess(items: DailyCostsRequest['items'], products: readonly PricedProduct[]) {
    const byId = new Map(products.map((p) => [p.id, p]));
    return items.map((item) => {
      const product = byId.get(item.productId);
      if (!product) throw notFound();
      const counted = product.cost_paise !== item.costPaise;
      const newPricePaise = counted
        ? priceFromCost(item.costPaise, product.margin_pct)
        : product.price_paise;
      return {
        product,
        costPaise: item.costPaise,
        counted,
        newPricePaise,
        priceChanges: newPricePaise !== product.price_paise,
        bigChange: counted && isBigCostChange(product.cost_paise, item.costPaise),
        mrpExceeded: counted && product.mrp_paise !== null && newPricePaise > product.mrp_paise,
      };
    });
  }

  return {
    /** #9: the price grid in catalogue order. */
    async list(actor: AdminActor, query: PricesQuery): Promise<PricesResponse> {
      const day = today();
      const rows = await d.repo.listed(d.db, day);
      const showCost = can(actor, 'finance:view_cost_profit');
      const q = query.q?.toLowerCase();
      return {
        items: rows
          .filter((row) => query.categoryId === undefined || row.category_id === query.categoryId)
          .filter((row) => !q || `${row.name} ${row.name_hi}`.toLowerCase().includes(q))
          .map((row) => toPriceRow(row, day, showCost)),
        summary: {
          updatedToday: rows.filter((row) => isUpdatedToday(row, day)).length,
          total: rows.length,
        },
      };
    },

    /** #10: the review modal's rows; unknown or removed products answer 404. */
    async preview(actor: AdminActor, input: DailyCostsRequest): Promise<DailyCostsPreviewResponse> {
      const products = await d.repo.products(
        d.db,
        input.items.map((i) => i.productId),
        false,
      );
      const rows = assess(
        input.items,
        products.filter((p) => p.archived_at === null),
      );
      const showCost = can(actor, 'finance:view_cost_profit');
      return {
        items: rows.map((row) => ({
          productId: row.product.id,
          counted: row.counted,
          ...(showCost
            ? { oldCostPaise: row.product.cost_paise, newCostPaise: row.costPaise }
            : {}),
          oldPricePaise: row.product.price_paise,
          newPricePaise: row.newPricePaise,
          priceChanges: row.priceChanges,
          bigChange: row.bigChange,
          mrpExceeded: row.mrpExceeded,
        })),
        summary: {
          costsEntered: rows.filter((r) => r.counted).length,
          pricesChange: rows.filter((r) => r.priceChanges).length,
          bigChanges: rows.filter((r) => r.bigChange).length,
        },
      };
    },

    /** #11: "Save & update prices" in one transaction; one price above its MRP stops all. */
    saveDailyCosts(actor: AdminActor, input: DailyCostsRequest): Promise<DailyCostsResponse> {
      const showCost = can(actor, 'finance:view_cost_profit');
      return inTransaction(d.db, async (trx): Promise<DailyCostsResponse> => {
        const products = await d.repo.products(
          trx,
          input.items.map((i) => i.productId),
          true,
        );
        const rows = assess(input.items, products);
        if (rows.some((r) => r.product.archived_at !== null)) throw productArchived();
        for (const { product, mrpExceeded } of rows) {
          if (mrpExceeded && product.mrp_paise !== null) {
            throw priceAboveMrp(product.mrp_paise, product.id);
          }
        }
        const saved = rows.filter((r) => r.counted);
        for (const row of saved) {
          await d.repo.saveCost(trx, row.product.id, {
            cost_paise: row.costPaise,
            price_paise: row.newPricePaise,
            updated_by_user_id: actor.userId,
            ...(row.priceChanges ? { price_changed_at: d.clock.now() } : {}),
          });
        }
        const day = today();
        await d.repo.addPriceHistory(
          trx,
          saved.map((row) => ({
            product_id: row.product.id,
            business_date: day,
            cost_paise: row.costPaise,
            price_paise: row.newPricePaise,
            margin_pct: row.product.margin_pct,
            changed_by_user_id: actor.userId,
          })),
        );
        const [first] = saved;
        if (first) {
          await d.outbox.insert(trx, {
            type: 'product.updated',
            entityType: 'product',
            entityId: String(first.product.id),
            actorId: actor.userId,
            payload: { productIds: saved.map((r) => r.product.id), fields: ['cost', 'price'] },
            activity: { type: 'price', text: activityText.dailyCostsEntered(saved.length) },
          });
          await d.audit.insert(trx, {
            actorType: 'admin_user',
            actorId: actor.userId,
            action: 'prices.daily_cost',
            entityType: 'product',
            entityId: String(first.product.id),
            after: saved.map((r) => ({
              productId: r.product.id,
              costPaise: r.costPaise,
              pricePaise: r.newPricePaise,
            })),
            requestId: actor.requestId,
          });
        }
        return {
          saved: saved.map((r) => ({
            productId: r.product.id,
            ...(showCost ? { costPaise: r.costPaise } : {}),
            pricePaise: r.newPricePaise,
            priceChanged: r.priceChanges,
          })),
          skipped: rows.filter((r) => !r.counted).map((r) => r.product.id),
          summary: {
            saved: saved.length,
            pricesChanged: saved.filter((r) => r.priceChanges).length,
          },
        };
      });
    },

    /** #12: "In stock" / "Out" for items whose stock is not counted. */
    setAvailability(
      actor: AdminActor,
      id: number,
      available: boolean,
    ): Promise<{ productId: number; available: boolean; version: number }> {
      return inTransaction(d.db, async (trx) => {
        const [product] = await d.repo.products(trx, [id], true);
        if (!product) throw notFound();
        if (product.archived_at !== null) throw productArchived();
        if (product.track_stock) throw productTracked();
        if (product.available === available) {
          return { productId: id, available, version: versionOf(product.updated_at) };
        }
        const row = await d.repo.setAvailability(trx, id, available, actor.userId);
        await d.outbox.insert(trx, {
          type: 'product.updated',
          entityType: 'product',
          entityId: String(id),
          actorId: actor.userId,
          payload: { productIds: [id], fields: ['availability'] },
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'product.availability',
          entityType: 'product',
          entityId: String(id),
          before: { available: product.available },
          after: { available },
          requestId: actor.requestId,
        });
        return { productId: id, available, version: versionOf(row.updated_at) };
      });
    },
  };
}

export type PricesService = ReturnType<typeof createPricesService>;
