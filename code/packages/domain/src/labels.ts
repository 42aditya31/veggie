/**
 * Units and display names (07 §4 `labels`).
 *
 * Sources: pos/data-model.md "Units and labels" (S7): kg and g products are both priced per kg;
 * piece "pc", packet "pkt". 05 §B.13.3 `fullName` → "Potato (Aloo)".
 */
export const UNITS = ['kg', 'g', 'piece', 'bunch', 'dozen', 'packet'] as const;
export type Unit = (typeof UNITS)[number];

const LABELS: Record<Unit, string> = {
  kg: 'kg',
  g: 'kg',
  piece: 'pc',
  bunch: 'bunch',
  dozen: 'dozen',
  packet: 'pkt',
};

/** The unit a price is written in: "/ kg", "/ pc", "/ pkt". */
export function unitLabel(unit: Unit): string {
  return LABELS[unit];
}

/** The display name with the local name in brackets, when there is one. */
export function fullName(name: string, nameHi: string | null): string {
  const local = nameHi?.trim() ?? '';
  return local === '' ? name : `${name} (${local})`;
}
