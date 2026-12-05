import type { Database } from '@vp/database';
import { sql } from 'kysely';

export interface StockDelta {
  productId: number;
  /** Negative takes stock (a sale), positive returns it (an edit that removes items). */
  deltaMilli: number;
}

export interface StockResult {
  productId: number;
  onHandMilli: number;
  /** This change flagged the product for a count (stock went below zero). */
  mismatchRaised: boolean;
}

/**
 * The POS's two stock changes, sale and bill edit (06 §B.4, F7): a movement row and the level
 * update, product by product in ascending id (the lock order, 14 §6). Stock may go negative;
 * then `mismatch` is raised once. Returns never clear it: only the Admin's count does.
 */
export function createStockRepository() {
  return {
    async applyStockDeltas(
      db: Database,
      deltas: readonly StockDelta[],
      ref: { type: 'sale' | 'bill_edit'; billNo: string; cashierId: number; now: Date },
    ): Promise<StockResult[]> {
      const results: StockResult[] = [];
      for (const d of [...deltas].sort((a, b) => a.productId - b.productId)) {
        if (d.deltaMilli === 0) continue;
        await db
          .insertInto('inventory.stock_movements')
          .values({
            product_id: d.productId,
            type: ref.type,
            delta_milli: d.deltaMilli,
            ref_type: 'bill',
            ref_id: ref.billNo,
            actor_type: 'cashier',
            actor_id: ref.cashierId,
            created_at: ref.now,
          })
          .execute();
        const row = await sql<{ on_hand_milli: string; raised: boolean }>`
          update inventory.stock_levels
             set on_hand_milli  = on_hand_milli + ${d.deltaMilli},
                 mismatch       = mismatch or (on_hand_milli + ${d.deltaMilli} < 0),
                 mismatch_since = case when not mismatch and on_hand_milli + ${d.deltaMilli} < 0
                                       then ${ref.now} else mismatch_since end,
                 updated_at     = ${ref.now}
           where product_id = ${d.productId}
       returning on_hand_milli,
                 (mismatch and mismatch_since = ${ref.now}) as raised`.execute(db);
        const level = row.rows[0];
        if (!level) throw new Error(`stock_levels row missing for product ${String(d.productId)}`);
        results.push({
          productId: d.productId,
          onHandMilli: Number(level.on_hand_milli),
          mismatchRaised: level.raised,
        });
      }
      return results;
    },
  };
}

export type StockRepository = ReturnType<typeof createStockRepository>;
