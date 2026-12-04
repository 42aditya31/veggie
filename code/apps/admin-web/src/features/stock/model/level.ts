import type { ProductUnit } from '@vp/admin-contracts';

/** "Level" bar width (03 C.8): on-hand ÷ 50 kg for kg/g items, ÷ 30 otherwise, clamped 2–100 %. */
export function levelPct(onHandMilli: number, unit: ProductUnit): number {
  const full = unit === 'kg' || unit === 'g' ? 50_000 : 30_000;
  return Math.max(2, Math.min(100, Math.round((onHandMilli / full) * 100)));
}

/** Running low: 3 or less on hand, zero and negative included (04 #20). */
export function isLow(onHandMilli: number): boolean {
  return onHandMilli <= 3_000;
}
