import { AppError } from '@vp/server-core';
import { describe, expect, it } from 'vitest';

import { computeEdit, type CurrentLine } from '@/modules/edits/edit-calc';

/**
 * 06 §C.11 edit-calc, exhaustively (F.8). The bill: 1.25 kg tomato (₹50), 2 dozen banana (₹120),
 * 0.5 kg tomato (₹20) = ₹190.
 */
const CURRENT: CurrentLine[] = [
  { lineNo: 1, productId: 1, unit: 'kg', unitPricePaise: 4000, qtyMilli: 1250, amountPaise: 5000 },
  {
    lineNo: 2,
    productId: 2,
    unit: 'dozen',
    unitPricePaise: 6000,
    qtyMilli: 2000,
    amountPaise: 12_000,
  },
  { lineNo: 3, productId: 1, unit: 'kg', unitPricePaise: 4000, qtyMilli: 500, amountPaise: 2000 },
];
const TOTAL = 19_000;
const edit = (...lines: [number, number][]) =>
  computeEdit(
    CURRENT,
    lines.map(([lineNo, qtyMilli]) => ({ lineNo, qtyMilli })),
    TOTAL,
  );

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  throw new Error('expected an AppError');
}

describe('computeEdit: refusals', () => {
  it('a line the bill does not have (no new items, OD-41)', () => {
    expect(codeOf(() => edit([4, 1000]))).toBe('EDIT_ADDS_ITEM');
  });

  it('a fraction of a counted product', () => {
    expect(codeOf(() => edit([2, 1500]))).toBe('VALIDATION_FAILED');
  });

  it('nothing changed', () => {
    expect(codeOf(() => edit([1, 1250]))).toBe('EDIT_NO_CHANGE');
    expect(codeOf(() => edit())).toBe('EDIT_NO_CHANGE');
  });
});

describe('computeEdit: new revision', () => {
  it('a reduction refunds the difference at the captured price', () => {
    expect(edit([1, 1000])).toEqual({
      changed: [{ lineNo: 1, newQtyMilli: 1000, newAmountPaise: 4000 }],
      subtotalPaise: 18_000,
      roundOffPaise: 0,
      totalPaise: 18_000,
      deltaPaise: -1000,
      isVoid: false,
      status: 'edited',
      refundPaise: 1000,
      productChanges: [{ productId: 1, changeMilli: -250 }],
    });
  });

  it('an increase collects the difference', () => {
    expect(edit([2, 3000])).toMatchObject({ totalPaise: 25_000, deltaPaise: 6000, refundPaise: 0 });
  });

  it('a mixed reduce + increase nets the money and moves each product its own way', () => {
    const plan = edit([1, 0], [2, 3000]);
    expect(plan).toMatchObject({
      totalPaise: 20_000,
      deltaPaise: 1000,
      refundPaise: 0,
      status: 'edited',
    });
    expect(plan.changed).toEqual([
      { lineNo: 1, newQtyMilli: 0, newAmountPaise: 0 },
      { lineNo: 2, newQtyMilli: 3000, newAmountPaise: 18_000 },
    ]);
    expect(plan.productChanges).toEqual([
      { productId: 1, changeMilli: -1250 },
      { productId: 2, changeMilli: 1000 },
    ]);
  });

  it('opposite changes on two lines of one product: same total, no stock change', () => {
    const plan = edit([1, 1500], [3, 250]);
    expect(plan.changed).toHaveLength(2);
    expect(plan).toMatchObject({
      totalPaise: TOTAL,
      deltaPaise: 0,
      refundPaise: 0,
      status: 'edited',
    });
    expect(plan.productChanges).toEqual([]);
  });

  it('rounds the new total half up to the rupee', () => {
    // 1.333 kg × ₹40 = ₹53.32 → subtotal ₹193.32 → ₹193.
    expect(edit([1, 1333])).toMatchObject({
      subtotalPaise: 19_332,
      roundOffPaise: -32,
      totalPaise: 19_300,
      deltaPaise: 300,
    });
  });

  it('removing every line voids the bill and refunds it all', () => {
    expect(edit([1, 0], [2, 0], [3, 0])).toMatchObject({
      isVoid: true,
      status: 'voided',
      subtotalPaise: 0,
      totalPaise: 0,
      deltaPaise: -TOTAL,
      refundPaise: TOTAL,
    });
  });
});
