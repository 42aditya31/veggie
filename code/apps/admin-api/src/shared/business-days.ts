/** Calendar sums over business dates (`YYYY-MM-DD`, IST days), in UTC so no clock shifts them. */

const DAY_MS = 86_400_000;
const at = (date: string): number => Date.parse(`${date}T00:00:00Z`);
const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const addDays = (date: string, days: number): string => iso(at(date) + days * DAY_MS);

/** Every date from `from` to `to`, both included. */
export function datesBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let ms = at(from); ms <= at(to); ms += DAY_MS) days.push(iso(ms));
  return days;
}

export const daysBetween = (from: string, to: string): number => (at(to) - at(from)) / DAY_MS + 1;

export const monthStart = (date: string): string => `${date.slice(0, 8)}01`;

/** The last day of the month a date falls in. */
export function monthEnd(date: string): string {
  const d = new Date(at(monthStart(date)));
  d.setUTCMonth(d.getUTCMonth() + 1);
  return iso(d.getTime() - DAY_MS);
}

/** `round((current − previous) / previous × 100)`; null when previous is 0 (04 §C.2). */
export const deltaPct = (current: number, previous: number): number | null =>
  previous === 0 ? null : Math.round(((current - previous) / previous) * 100);

/** `round(part / whole × 100)`; null when whole is 0. */
export const sharePct = (part: number, whole: number): number | null =>
  whole === 0 ? null : Math.round((part / whole) * 100);
