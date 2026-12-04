import type {
  DailyCostsPreviewResponse,
  DailyCostsRequest,
  PricesResponse,
} from '@vp/admin-contracts';
import { isBigCostChange, priceFromCost } from '@vp/domain';

import { parseInrInput } from '@/shared/lib/format';

import type { Drafts } from './drafts-store';

type Row = PricesResponse['items'][number];

/** A draft that counts as an edit (03 C.6, E1), with its price effect. */
export interface PriceEdit {
  productId: number;
  name: string;
  costPaise: number;
  /** ‡ Absent for the Manager. */
  oldCostPaise: number | undefined;
  oldPricePaise: number;
  newPricePaise: number;
  priceChanges: boolean;
  big: boolean;
}

/** Every parseable draft (> 0, ≤ max, ≤ 2 decimals) as a request item; blank or junk is ignored. */
export function draftItems(drafts: Drafts): DailyCostsRequest['items'] {
  const items: DailyCostsRequest['items'] = [];
  for (const [id, text] of Object.entries(drafts)) {
    const costPaise = parseInrInput(text);
    if (costPaise !== null) items.push({ productId: Number(id), costPaise });
  }
  return items;
}

/**
 * Drafts that count as edits. With cost and margin (Owner): a valid draft ≠ the current cost, the
 * price worked out locally. Without them (Manager): only what the server preview counted.
 */
export function countedEdits(
  rows: readonly Row[],
  drafts: Drafts,
  preview: DailyCostsPreviewResponse | undefined,
): PriceEdit[] {
  const byId = new Map(rows.map((row) => [row.productId, row]));
  const previewById = new Map(preview?.items.map((item) => [item.productId, item]));
  const edits: PriceEdit[] = [];
  for (const { productId, costPaise } of draftItems(drafts)) {
    const row = byId.get(productId);
    if (row === undefined) continue;
    const base = { productId, name: row.name, costPaise, oldPricePaise: row.pricePaise };
    if (row.costPaise !== undefined && row.marginPct !== undefined) {
      if (costPaise === row.costPaise) continue;
      const newPricePaise = priceFromCost(costPaise, row.marginPct);
      edits.push({
        ...base,
        oldCostPaise: row.costPaise,
        newPricePaise,
        priceChanges: newPricePaise !== row.pricePaise,
        big: row.costPaise > 0 && isBigCostChange(row.costPaise, costPaise),
      });
    } else {
      const item = previewById.get(productId);
      if (item?.counted !== true) continue;
      edits.push({
        ...base,
        oldCostPaise: undefined,
        newPricePaise: item.newPricePaise,
        priceChanges: item.priceChanges,
        big: item.bigChange,
      });
    }
  }
  return edits;
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/** "{n} costs entered · {k} prices change", exact singulars (03 C.6 [Confirmed]). */
export function editsLabel(costs: number, prices: number): string {
  return `${plural(costs, 'cost entered', 'costs entered')} · ${plural(prices, 'price changes', 'prices change')}`;
}

export function bigLabel(count: number): string {
  return plural(count, 'big change', 'big changes');
}

export function savedLabel(count: number): string {
  return `${plural(count, 'cost saved', 'costs saved')} · new prices live on the POS`;
}
