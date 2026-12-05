import { billTotals, lineAmount } from '@vp/domain';
import { type Unit, WEIGHED_UNITS } from '@vp/pos-contracts';

import { editAddsItem, editNoChange, fieldInvalid } from '@/shared/errors';

export interface CurrentLine {
  lineNo: number;
  productId: number;
  unit: Unit;
  unitPricePaise: number;
  qtyMilli: number;
  amountPaise: number;
}

export interface ChangedLine {
  lineNo: number;
  /** 0 = removed: no new version is written. */
  newQtyMilli: number;
  newAmountPaise: number;
}

export interface EditPlan {
  changed: ChangedLine[];
  subtotalPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  /** < 0 refund, > 0 collect. */
  deltaPaise: number;
  isVoid: boolean;
  status: 'edited' | 'voided';
  refundPaise: number;
  /** Per product, Σ(new − old); only non-zero ones ([Confirmed] removed/added). */
  productChanges: { productId: number; changeMilli: number }[];
}

const QTY_MESSAGE = 'Something is wrong with this edit. Check the quantities.';

/**
 * The new revision of a bill (06 §C.11 `edit-calc`): captured prices are kept, totals come from
 * `@vp/domain`, removing every line voids the bill. Checks 4–5 (no new items, whole units for
 * counted products) and "no change" happen here too. Pure.
 */
export function computeEdit(
  current: readonly CurrentLine[],
  requested: readonly { lineNo: number; qtyMilli: number }[],
  billTotalPaise: number,
): EditPlan {
  const byLineNo = new Map(current.map((c) => [c.lineNo, c]));
  for (const r of requested) if (!byLineNo.has(r.lineNo)) throw editAddsItem();
  for (const [i, r] of requested.entries()) {
    const line = byLineNo.get(r.lineNo);
    if (line && !WEIGHED_UNITS.includes(line.unit) && r.qtyMilli % 1000 !== 0) {
      throw fieldInvalid(`lines.${String(i)}.qtyMilli`, QTY_MESSAGE);
    }
  }

  const wanted = new Map(requested.map((r) => [r.lineNo, r.qtyMilli]));
  const changed: ChangedLine[] = [];
  const newAmounts: number[] = [];
  const perProduct = new Map<number, number>();
  for (const c of current) {
    const newQty = wanted.get(c.lineNo) ?? c.qtyMilli;
    const newAmount = newQty > 0 ? lineAmount(c.unitPricePaise, newQty) : 0;
    if (newQty > 0) newAmounts.push(newAmount);
    if (newQty !== c.qtyMilli) {
      changed.push({ lineNo: c.lineNo, newQtyMilli: newQty, newAmountPaise: newAmount });
      perProduct.set(c.productId, (perProduct.get(c.productId) ?? 0) + (newQty - c.qtyMilli));
    }
  }
  if (changed.length === 0) throw editNoChange();

  const totals = billTotals(newAmounts);
  const isVoid = newAmounts.length === 0;
  const deltaPaise = totals.totalPaise - billTotalPaise;
  return {
    changed,
    ...totals,
    deltaPaise,
    isVoid,
    status: isVoid ? 'voided' : 'edited',
    refundPaise: Math.max(0, -deltaPaise),
    productChanges: [...perProduct]
      .filter(([, change]) => change !== 0)
      .map(([productId, changeMilli]) => ({ productId, changeMilli })),
  };
}
