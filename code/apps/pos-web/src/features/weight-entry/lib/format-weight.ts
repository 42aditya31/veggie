/** A scale readout with 3 decimals in kg, "1.235" (05 §D.2 `formatWeight3`), from integers only. */
export function formatWeight3(milli: number): string {
  const m = Math.max(0, milli);
  const grams = m % 1_000;
  return `${String((m - grams) / 1_000)}.${String(grams).padStart(3, '0')}`;
}
