/** India Standard Time is UTC+05:30 all year: there is no daylight saving. */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/**
 * The shop's business date for an instant: the calendar date in Asia/Kolkata, which changes at
 * midnight IST (02 F9, OD-10). Returned as `YYYY-MM-DD`, the wire format of every `…Date` field.
 */
export function businessDate(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
