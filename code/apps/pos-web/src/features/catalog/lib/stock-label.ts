import type { Unit } from '@vp/domain';

import { qtyLabel } from '@/shared/lib/qty-label';

export { qtyLabel };

/** The tile's stock label (05 §C.3.5): tracked products only; "Stock 0" at or below zero. */
export function stockLabel(unit: Unit, onHandMilli: number | null): string | null {
  if (onHandMilli === null) return null;
  return onHandMilli <= 0 ? 'Stock 0' : qtyLabel(unit, onHandMilli);
}

/** Amber at 2 units or less (05 §C.3.5). */
export const isLowStock = (onHandMilli: number): boolean => onHandMilli <= 2_000;
