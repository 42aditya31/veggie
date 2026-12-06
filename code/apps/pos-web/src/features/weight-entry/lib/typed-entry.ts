/** At most 7 characters, digits and one "." ([Decision] fixes B9, 05 §B.10). */
export const MAX_ENTRY = 7;

export function appendEntry(entry: string, key: string): string {
  if (key === '.' && entry.includes('.')) return entry;
  return (entry + key).slice(0, MAX_ENTRY);
}

export { parseDecimalToMilli, parseRupeesToPaise } from '@/shared/lib/decimal';
