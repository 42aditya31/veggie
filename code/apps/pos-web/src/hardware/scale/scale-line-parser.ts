import { parseDecimalToMilli } from '@/shared/lib/decimal';

/** Lines longer than this are garbage (a wrong baud rate, a binary protocol) (05 §D.2). */
const MAX_LINE = 256;
const VALUE = /(-?\d+(?:\.\d+)?)\s*(kg|g)?/i;
const ST = /\bST\b/i;

/**
 * One scale line → gross weight in milli-kg (05 §D.2, [Confirmed] integrations §1). The first
 * number counts; no unit = kg; grams are already milli-kg. A negative reading (lift-off) is kept
 * and clamps to net 0 in the store. `hasStToken`: the scale itself says the weight is steady.
 */
export function parseScaleLine(line: string): { grossMilli: number; hasStToken: boolean } | null {
  if (line.length > MAX_LINE) return null;
  const m = VALUE.exec(line);
  if (m === null) return null;
  const raw = m[1] ?? '';
  const negative = raw.startsWith('-');
  const milli = parseDecimalToMilli(negative ? raw.slice(1) : raw);
  if (milli === null) return null;
  const grams = (m[2] ?? 'kg').toLowerCase() === 'g';
  // In grams the value is milli-kg already: whole grams, half up on the decimals.
  const value = grams ? Math.floor((milli + 500) / 1_000) : milli;
  return { grossMilli: negative ? -value : value, hasStToken: ST.test(line) };
}
