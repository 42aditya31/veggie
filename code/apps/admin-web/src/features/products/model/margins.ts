import type { ProductDto } from '@vp/admin-contracts';
import { priceFromCost } from '@vp/domain';

import { parseMarginInput } from './product-form';

/** Margin drafts in the Update margins drawer, by product id (strings, as typed). */
export type MarginDrafts = Readonly<Record<number, string>>;

export interface MarginRowState {
  text: string;
  marginPct: number | null;
  /** A valid margin other than the saved one (border `--leaf`, row `--leaf-50`). */
  changed: boolean;
  pricePaise: number | null;
  earnPaise: number | null;
}

export function marginRow(row: ProductDto, drafts: MarginDrafts): MarginRowState {
  const text = drafts[row.id] ?? (row.marginPct === undefined ? '' : String(row.marginPct));
  const marginPct = parseMarginInput(text);
  const pricePaise =
    marginPct !== null && row.costPaise !== undefined
      ? priceFromCost(row.costPaise, marginPct)
      : null;
  return {
    text,
    marginPct,
    changed: marginPct !== null && marginPct !== row.marginPct,
    pricePaise,
    earnPaise:
      pricePaise !== null && row.costPaise !== undefined ? pricePaise - row.costPaise : null,
  };
}

const products = (n: number) => `${String(n)} ${n === 1 ? 'product' : 'products'}`;

/** Footer status (03 C.7 [Confirmed]): blanks first, then changes, else "No changes yet". */
export function marginsStatus(rows: readonly ProductDto[], drafts: MarginDrafts): string {
  const states = rows.map((row) => marginRow(row, drafts));
  const missing = states.filter((s) => s.marginPct === null).length;
  if (missing > 0) return `${products(missing)} missing a margin`;
  const changed = states.filter((s) => s.changed).length;
  if (changed > 0) return `${products(changed)} changed · prices update on save`;
  return 'No changes yet';
}

/** #19 items: only the changed products. */
export function changedMargins(
  rows: readonly ProductDto[],
  drafts: MarginDrafts,
): { productId: number; marginPct: number }[] {
  return rows.flatMap((row) => {
    const state = marginRow(row, drafts);
    return state.changed && state.marginPct !== null
      ? [{ productId: row.id, marginPct: state.marginPct }]
      : [];
  });
}
