/** India Standard Time is UTC+05:30 all year: there is no daylight saving. */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/**
 * The shop's business date for an instant: the calendar date in Asia/Kolkata, which changes at
 * midnight IST (02 F9, OD-10). Returned as `YYYY-MM-DD`, the wire format of every `…Date` field.
 */
export function businessDate(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A business date as the screens and exports show it: `2026-11-22` → "22-11-2026". */
export function formatDate(date: string): string {
  if (!ISO_DATE.test(date)) throw new RangeError(`formatDate expects YYYY-MM-DD, got "${date}"`);
  return `${date.slice(8, 10)}-${date.slice(5, 7)}-${date.slice(0, 4)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A pay month (`YYYY-MM-01`) as the screens name it: "Nov 2026" (04 §C.11). */
export function formatPayMonth(month: string): string {
  const name = ISO_DATE.test(month) ? MONTHS[Number(month.slice(5, 7)) - 1] : undefined;
  if (name === undefined) throw new RangeError(`formatPayMonth expects YYYY-MM-DD, got "${month}"`);
  return `${name} ${month.slice(0, 4)}`;
}
