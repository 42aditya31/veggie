import { MAX_UNIT_COST_PAISE, type ProductUnit } from '@vp/admin-contracts';
import { businessDate, formatDate, formatQtyNumber } from '@vp/domain';

const MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;

/**
 * Relative time, 03 C.9 rule: "just now" · "{m} min ago" · "{h} h {m} m ago" under 24 h ·
 * "Yesterday" · "DD-MM-YYYY" (business date, Asia/Kolkata). Lives here until `@vp/domain` gains
 * `formatAgo` (03 Z-3).
 */
export function formatAgo(instant: string | Date, now: Date): string {
  const at = typeof instant === 'string' ? new Date(instant) : instant;
  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / MINUTE));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${String(minutes)} min ago`;
  if (minutes < DAY_MINUTES) {
    return `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} m ago`;
  }
  const day = businessDate(at);
  const yesterday = businessDate(new Date(now.getTime() - DAY_MINUTES * MINUTE));
  return day === yesterday ? 'Yesterday' : formatDate(day);
}

const RUPEES = /^(\d+)(?:\.(\d{0,2}))?$/;

/**
 * A typed rupee amount → paise, or null when it is not a usable amount (03 B.9): ₹ sign, spaces
 * and Indian grouping are ignored; at most 2 decimals; > 0 and ≤ the contract maximum. Lives here
 * until `@vp/domain` gains `parseInrInput` (03 Z-3).
 */
export function parseInrInput(text: string): number | null {
  const match = RUPEES.exec(text.replace(/[₹,\s]/g, ''));
  if (!match) return null;
  const [, whole = '', fraction = ''] = match;
  if (whole.length > 9) return null;
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return paise > 0 && paise <= MAX_UNIT_COST_PAISE ? paise : null;
}

/**
 * A typed rupee amount → paise for payments and expenses (03 B.9): the same rules as
 * `parseInrInput` (₹, spaces and grouping ignored; ≤ 2 decimals; > 0) without the unit-cost cap.
 */
export function parseAmountInput(text: string): number | null {
  const match = RUPEES.exec(text.replace(/[₹,\s]/g, ''));
  if (!match) return null;
  const [, whole = '', fraction = ''] = match;
  if (whole.length > 9) return null;
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return paise > 0 ? paise : null;
}

const UNIT_LABELS: Record<ProductUnit, string> = {
  kg: 'kg',
  g: 'kg', // gram-sold items are priced and counted per kg (03 C.6)
  piece: 'pc',
  bunch: 'bunch',
  dozen: 'dozen',
  packet: 'pkt',
};

/** The unit as the price grid names it: "per kg", "per pc" (03 C.6 [Confirmed]). */
export function unitLabel(unit: ProductUnit): string {
  return UNIT_LABELS[unit];
}

/** A milli-unit stock quantity with its unit label: "18.5 kg", "12 pc". */
export function formatQty(qtyMilli: number, unit: ProductUnit): string {
  return `${formatQtyNumber(qtyMilli)} ${unitLabel(unit)}`;
}
