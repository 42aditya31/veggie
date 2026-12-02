const wholeRupees = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const withPaise = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * An amount for an export cell: plain rupees, no symbol or grouping, paise only when there are
 * some: "9800", "9800.50" (04 #57).
 */
export function formatRupeesPlain(paise: number): string {
  if (!Number.isSafeInteger(paise))
    throw new RangeError(`paise must be an integer, got ${String(paise)}`);
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rest = abs % 100;
  const rupees = String((abs - rest) / 100);
  return rest === 0 ? `${sign}${rupees}` : `${sign}${rupees}.${String(rest).padStart(2, '0')}`;
}

/**
 * An amount in paise as the screens show it, with Indian digit grouping: "₹4,000",
 * "₹1,00,000". Whole rupees by default (paise shown only when there are some); `decimals: 2`
 * for line amounts, "₹4,000.00" (07 §4).
 */
export function formatInr(paise: number, options: { decimals?: 'auto' | 2 } = {}): string {
  const rupees = paise / 100;
  const format = options.decimals === 2 || !Number.isInteger(rupees) ? withPaise : wholeRupees;
  return `₹${format.format(rupees)}`;
}
