import { type Unit, unitLabel } from './labels';

/**
 * A milli-unit quantity as a plain number in its unit, as the activity lines write it
 * (04 §C.5): 5000 → "5", 2500 → "2.5", 250 → "0.25". Gram-sold items count in kg.
 */
export function formatQtyNumber(qtyMilli: number): string {
  return String(qtyMilli / 1_000);
}

/** The cost of a quantity at a unit cost, half up to the paisa (04 #22): `cost × qty ÷ 1000`. */
export function costOfQtyPaise(unitCostPaise: number, qtyMilli: number): number {
  return Math.floor((unitCostPaise * qtyMilli + 500) / 1_000);
}

/**
 * A line quantity as the POS shows it (pos/pages/billing.md "Quantity display", S253): weighed
 * under 1 kg in grams ("250 g"), otherwise 3 decimals in kg ("1.250 kg"); counted in whole
 * units with the unit label ("2 pc"). Weighed quantities are milli-kg for both kg and g items.
 * Built from integers, so no float rounding can change a digit.
 */
export function formatQty(unit: Unit, qtyMilli: number): string {
  if (!Number.isSafeInteger(qtyMilli))
    throw new RangeError(`qtyMilli must be an integer, got ${String(qtyMilli)}`);
  if (unit === 'kg' || unit === 'g') {
    if (qtyMilli < 1_000) return `${String(qtyMilli)} g`;
    const grams = qtyMilli % 1_000;
    return `${String((qtyMilli - grams) / 1_000)}.${String(grams).padStart(3, '0')} kg`;
  }
  return `${formatQtyNumber(qtyMilli)} ${unitLabel(unit)}`;
}
