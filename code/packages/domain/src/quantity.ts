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
