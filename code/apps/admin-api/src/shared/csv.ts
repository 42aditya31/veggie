/**
 * CSV files the Admin exports (04 #57): RFC 4180 with CRLF line ends, a UTF-8 byte-order mark so
 * spreadsheet apps read ₹ and Indian names correctly, and a guard against formula injection.
 */

/** Opens every file. */
export const CSV_BOM = '\ufeff';

/** A cell a spreadsheet would run as a formula starts with one of these (04 #57 [Decision]). */
const FORMULA_START = /^[=+\-@\t\r]/;

/** One cell: `'`-prefixed if it could run as a formula, quoted when it holds `"`, `,` or a newline. */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** One row, with the CRLF every line ends with. */
export const csvLine = (cells: readonly string[]): string => `${cells.map(csvCell).join(',')}\r\n`;
