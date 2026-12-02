/**
 * CSV files the Admin exports (04 #57): RFC 4180 with CRLF line ends, a UTF-8 byte-order mark so
 * spreadsheet apps read ₹ and Indian names correctly, and a guard against formula injection.
 */

const BOM = '﻿';

/** A cell a spreadsheet would run as a formula starts with one of these (04 #57 [Decision]). */
const FORMULA_START = /^[=+\-@\t\r]/;

/** One cell: `'`-prefixed if it could run as a formula, quoted when it holds `"`, `,` or a newline. */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The whole file: header row, then one line per row, CRLF after every line. */
export function csvFile(header: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines = [header, ...rows].map((cells) => cells.map(csvCell).join(','));
  return `${BOM}${lines.map((line) => `${line}\r\n`).join('')}`;
}
