/**
 * Bill maths shared by the POS Frontend (previews) and the POS Backend (authoritative), so the
 * total a cashier sees is the total the server saves (02 §9 F3, 05 §B.13.3, 06 §C.7, §C.11).
 */

function assertSafeInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, got ${String(value)}`);
  }
}

/** `numerator ÷ denominator`, half up, for non-negative integers. */
function divideHalfUp(numerator: number, denominator: number): number {
  assertSafeInteger('numerator', numerator);
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

/**
 * A line's amount (02 §9 F3): `roundHalfUp(price × qty ÷ 1000)` paise, the price per kg or per
 * unit and the quantity in milli-units. Stored with the line (fixes [Confirmed] B1).
 */
export function lineAmount(unitPricePaise: number, qtyMilli: number): number {
  assertSafeInteger('unitPricePaise', unitPricePaise);
  assertSafeInteger('qtyMilli', qtyMilli);
  return divideHalfUp(unitPricePaise * qtyMilli, 1_000);
}

export interface BillTotals {
  subtotalPaise: number;
  /** total − subtotal: "+₹0.40" or "−₹0.25". */
  roundOffPaise: number;
  totalPaise: number;
}

/**
 * Subtotal = Σ line amounts; total = subtotal rounded half up to the whole rupee; round off =
 * total − subtotal (02 §9 F3). No lines (a void) gives zeros.
 */
export function billTotals(amountsPaise: readonly number[]): BillTotals {
  let subtotalPaise = 0;
  for (const amount of amountsPaise) {
    assertSafeInteger('amountPaise', amount);
    subtotalPaise += amount;
  }
  const totalPaise = divideHalfUp(subtotalPaise, 100) * 100;
  return { subtotalPaise, roundOffPaise: totalPaise - subtotalPaise, totalPaise };
}

/**
 * The quantity a typed amount buys at a price (OD-34, 05 §B.13.3): `roundHalfUp(amount × 1000 ÷
 * price)` milli-units. The line's amount is then `lineAmount` of that quantity, not the typed one.
 */
export function amountToQtyMilli(amountPaise: number, unitPricePaise: number): number {
  assertSafeInteger('amountPaise', amountPaise);
  if (!Number.isSafeInteger(unitPricePaise) || unitPricePaise <= 0) {
    throw new RangeError(
      `unitPricePaise must be a positive integer, got ${String(unitPricePaise)}`,
    );
  }
  return divideHalfUp(amountPaise * 1_000, unitPricePaise);
}

export type ApprovalReason = 'billed_by_other' | 'void' | 'refund_above_limit';

export interface ApprovalInput {
  actorRole: 'cashier' | 'manager';
  actorCashierCode: string;
  billCashierCode: string;
  /** The edit removes every line. */
  isVoid: boolean;
  /** max(0, −delta) of this edit. */
  refundPaise: number;
  /** `store_settings.edit_limit_paise`, per edit (OD-09). */
  limitPaise: number;
}

/**
 * Whether a bill edit needs a Manager's or the owner's PIN, and why (02 §7.2, [Confirmed] POS
 * "PIN requirement rule"): a Manager never does; otherwise another cashier's bill, then a void,
 * then a refund above the limit. Collections never need a PIN on an own bill.
 */
export function needsApproval(input: ApprovalInput): ApprovalReason | null {
  if (input.actorRole === 'manager') return null;
  if (input.billCashierCode !== input.actorCashierCode) return 'billed_by_other';
  if (input.isVoid) return 'void';
  if (input.refundPaise > input.limitPaise) return 'refund_above_limit';
  return null;
}
