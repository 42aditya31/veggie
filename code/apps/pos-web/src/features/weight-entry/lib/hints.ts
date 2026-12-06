import { formatQtyNumber, type Unit } from '@vp/domain';

import { qtyLabel } from '@/shared/lib/qty-label';

import { parseDecimalToMilli } from './typed-entry';
import type { WeightMode } from './weight-calc';

/** "Did you mean 250 g?" when a kg entry is 50 or more ([Confirmed] L623–625). */
export function gramsHint(mode: WeightMode, entry: string): string | null {
  if (mode !== 'kg') return null;
  const milli = parseDecimalToMilli(entry);
  if (milli === null || milli < 50_000) return null;
  return `Did you mean ${formatQtyNumber(milli)} g? Tap to switch to grams.`;
}

/**
 * Non-blocking stock warning ([Confirmed] L621–626): the line would take a tracked product below
 * zero. The quantity shown is what is left after the cart, as the design computes it.
 */
export function stockWarning(
  product: { unit: Unit; trackStock: boolean; onHandMilli: number | null },
  qtyInCartMilli: number,
  qtyMilli: number,
): string | null {
  if (!product.trackStock || product.onHandMilli === null || qtyMilli <= 0) return null;
  if (product.onHandMilli - qtyInCartMilli - qtyMilli >= 0) return null;
  const left = Math.max(0, product.onHandMilli - qtyInCartMilli);
  return `Stock shows ${qtyLabel(product.unit, left)}. Sell anyway? Enter adds it and flags a count check.`;
}
