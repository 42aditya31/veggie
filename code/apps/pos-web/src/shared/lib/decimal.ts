/**
 * Decimal text → an integer at a fixed scale, half up on the next digit, read from the **string**
 * so no float arithmetic touches a quantity or an amount (05 §B.13.3). Null when there is no number.
 */
function parseScaled(text: string, decimals: number): number | null {
  const match = /^(\d*)(?:\.(\d*))?$/.exec(text);
  if (match === null) return null;
  const whole = match[1] ?? '';
  const frac = match[2] ?? '';
  if (whole === '' && frac === '') return null;
  const scale = 10 ** decimals;
  const kept = frac.slice(0, decimals).padEnd(decimals, '0');
  const next = Number(frac.charAt(decimals) || '0');
  return Number(whole || '0') * scale + Number(kept) + (next >= 5 ? 1 : 0);
}

/** "1.25" → 1250, "0.2505" → 251. */
export const parseDecimalToMilli = (text: string): number | null => parseScaled(text, 3);

/** "24.96" → 2496 paise. */
export const parseRupeesToPaise = (text: string): number | null => parseScaled(text, 2);
