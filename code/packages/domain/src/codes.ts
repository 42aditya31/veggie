const DATE = /^(\d{4})-(\d{2})-\d{2}$/;

const lastTwoDigits = (year: number): string => String(year % 100).padStart(2, '0');

/**
 * The financial year (1 April – 31 March) of a business date, as used in document numbers:
 * 2026-11-30 → "2627", 2027-04-01 → "2728" (Settings "Invoice series": "2627" is FY 2026–27).
 */
export function fyCode(date: string): string {
  const match = DATE.exec(date);
  if (!match) throw new RangeError(`fyCode expects a YYYY-MM-DD date, got "${date}"`);
  const year = Number(match[1]);
  const startYear = Number(match[2]) >= 4 ? year : year - 1;
  return `${lastTwoDigits(startYear)}${lastTwoDigits(startYear + 1)}`;
}

/**
 * A document number from its series (14 §4.1): `VP-C-2627-000213` for a financial-year series,
 * `EMP-003` for one without a year (`fy` = ''). The value is zero-padded to `pad` digits.
 */
export function formatSeriesCode(
  seriesKey: string,
  fy: string,
  value: number,
  pad: number,
): string {
  const number = String(value).padStart(pad, '0');
  return fy === '' ? `${seriesKey}-${number}` : `${seriesKey}-${fy}-${number}`;
}
