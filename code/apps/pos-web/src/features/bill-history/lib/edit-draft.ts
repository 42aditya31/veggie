import type { BillDetail, Unit } from '@vp/pos-contracts';

/** − / + steps (05 §C.8.6): 500 milli for kg, 250 for g, one unit for counted items. */
export function stepFor(unit: Unit): number {
  if (unit === 'kg') return 500;
  if (unit === 'g') return 250;
  return 1_000;
}

/** Integer milli all the way, never below 0, no upper bound (raising collects money; fixes B8). */
export function stepQty(qtyMilli: number, unit: Unit, direction: 1 | -1): number {
  return Math.max(0, qtyMilli + direction * stepFor(unit));
}

/** The request's `lines`: only changed lines, 0 for a removed one (05 §C.8.9). */
export function changedLines(
  bill: BillDetail,
  qtyByLine: Readonly<Record<number, number>>,
): { lineNo: number; qtyMilli: number }[] {
  return bill.lines.flatMap((l) => {
    const q = qtyByLine[l.lineNo];
    return q === undefined || q === l.qtyMilli ? [] : [{ lineNo: l.lineNo, qtyMilli: q }];
  });
}

/**
 * The settlement chip chosen first ([Confirmed] L314): Udhaar for a bill on credit (never in v1,
 * OD-07), UPI when the sale was paid by UPI only, otherwise Cash.
 */
export function defaultSettlement(bill: BillDetail): 'cash' | 'upi' | 'credit' {
  if (bill.hasCredit) return 'credit';
  const sale = bill.payments.movements.filter((m) => m.direction === 'sale');
  return sale.length > 0 && sale.every((m) => m.mode === 'upi') ? 'upi' : 'cash';
}
