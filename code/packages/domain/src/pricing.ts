/**
 * Selling price from cost and margin (04 §C.3 [Confirmed] `priceFrom()`): the nearest rupee,
 * halves up, never below ₹1 (OD-30). Exact integer maths on paise.
 */
export function priceFromCost(costPaise: number, marginPct: number): number {
  const rupees = Math.floor((costPaise * (100 + marginPct) + 5_000) / 10_000);
  return 100 * Math.max(1, rupees);
}

/** A new cost more than 50 % away from the old one is flagged for a second look (04 §C.3 E3). */
export function isBigCostChange(oldCostPaise: number, newCostPaise: number): boolean {
  return 2 * Math.abs(newCostPaise - oldCostPaise) > oldCostPaise;
}
