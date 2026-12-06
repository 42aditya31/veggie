import { billTotals, lineAmount } from '@vp/domain';
import type { BillDetail } from '@vp/pos-contracts';

export interface PreviewLine {
  line: BillDetail['lines'][number];
  newQtyMilli: number;
  amountPaise: number;
  changed: boolean;
  removed: boolean;
}

export interface EditPreview {
  lines: PreviewLine[];
  subtotalPaise: number;
  totalPaise: number;
  /** New total − bill total: negative = refund, positive = collect. */
  deltaPaise: number;
  isVoid: boolean;
  changed: boolean;
}

/**
 * The edit preview (05 §C.8.6): the captured line prices, `lineAmount` and `billTotals` from
 * `@vp/domain` — the server's `edit-calc` runs the same, so the delta shown is the delta saved.
 */
export function editPreview(
  bill: BillDetail,
  qtyByLine: Readonly<Record<number, number>>,
): EditPreview {
  const lines = bill.lines.map((line) => {
    const newQtyMilli = qtyByLine[line.lineNo] ?? line.qtyMilli;
    return {
      line,
      newQtyMilli,
      amountPaise: newQtyMilli > 0 ? lineAmount(line.unitPricePaise, newQtyMilli) : 0,
      changed: newQtyMilli !== line.qtyMilli,
      removed: newQtyMilli === 0,
    };
  });
  const totals = billTotals(lines.filter((l) => l.newQtyMilli > 0).map((l) => l.amountPaise));
  return {
    lines,
    subtotalPaise: totals.subtotalPaise,
    totalPaise: totals.totalPaise,
    deltaPaise: totals.totalPaise - bill.totalPaise,
    isVoid: lines.every((l) => l.newQtyMilli === 0),
    changed: lines.some((l) => l.changed),
  };
}
