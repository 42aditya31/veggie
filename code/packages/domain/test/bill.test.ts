import { describe, expect, it } from 'vitest';

import { amountToQtyMilli, billTotals, lineAmount, needsApproval } from '../src';

describe('lineAmount (02 §9 F3)', () => {
  it('is price × quantity ÷ 1000, half up to the paisa', () => {
    expect(lineAmount(4_000, 1_500)).toBe(6_000); // ₹40/kg × 1.5 kg = ₹60
    expect(lineAmount(3_000, 1_235)).toBe(3_705); // ₹37.05
    expect(lineAmount(333, 1_500)).toBe(500); // 499.5 → 500
    expect(lineAmount(333, 1_499)).toBe(499); // 499.167 → 499
    expect(lineAmount(1_200, 2_000)).toBe(2_400); // 2 pieces
  });

  it('refuses inputs that are not safe integers', () => {
    expect(() => lineAmount(40.5, 1_000)).toThrow(RangeError);
    expect(() => lineAmount(4_000, 1.5)).toThrow(RangeError);
    expect(() => lineAmount(Number.MAX_SAFE_INTEGER, 999_999)).toThrow(RangeError);
  });
});

describe('billTotals (02 §9 F3)', () => {
  it('rounds the subtotal to the rupee, halves up, and gives the round off', () => {
    expect(billTotals([24_760])).toEqual({
      subtotalPaise: 24_760,
      roundOffPaise: 40,
      totalPaise: 24_800,
    });
    expect(billTotals([10_025, 2_000])).toEqual({
      subtotalPaise: 12_025,
      roundOffPaise: -25,
      totalPaise: 12_000,
    });
    expect(billTotals([1_050])).toEqual({
      subtotalPaise: 1_050,
      roundOffPaise: 50,
      totalPaise: 1_100,
    });
    expect(billTotals([1_049])).toEqual({
      subtotalPaise: 1_049,
      roundOffPaise: -49,
      totalPaise: 1_000,
    });
  });

  it('is zero for no lines, and for a subtotal under 50 paise', () => {
    expect(billTotals([])).toEqual({ subtotalPaise: 0, roundOffPaise: 0, totalPaise: 0 });
    expect(billTotals([40])).toEqual({ subtotalPaise: 40, roundOffPaise: -40, totalPaise: 0 });
  });
});

describe('amountToQtyMilli (OD-34)', () => {
  it('turns a typed amount into a quantity at the price, half up', () => {
    expect(amountToQtyMilli(5_000, 4_000)).toBe(1_250); // ₹50 of ₹40/kg = 1.25 kg
    expect(amountToQtyMilli(1_000, 3_000)).toBe(333); // 333.33 → 333
    expect(amountToQtyMilli(1_000, 6_000)).toBe(167); // 166.67 → 167
  });

  it('refuses a price that is not a positive integer', () => {
    expect(() => amountToQtyMilli(1_000, 0)).toThrow(RangeError);
  });
});

describe('needsApproval (02 §7.2)', () => {
  const own = {
    actorRole: 'cashier',
    actorCashierCode: 'CSH-001',
    billCashierCode: 'CSH-001',
    isVoid: false,
    refundPaise: 0,
    limitPaise: 50_000,
  } as const;

  it('never asks a Manager', () => {
    expect(
      needsApproval({ ...own, actorRole: 'manager', billCashierCode: 'CSH-002', isVoid: true }),
    ).toBeNull();
  });

  it('checks another cashier’s bill first, then a void, then the refund limit', () => {
    expect(
      needsApproval({ ...own, billCashierCode: 'CSH-002', isVoid: true, refundPaise: 90_000 }),
    ).toBe('billed_by_other');
    expect(needsApproval({ ...own, isVoid: true, refundPaise: 90_000 })).toBe('void');
    expect(needsApproval({ ...own, refundPaise: 50_001 })).toBe('refund_above_limit');
  });

  it('lets a refund up to the limit, and any collection, through on an own bill', () => {
    expect(needsApproval({ ...own, refundPaise: 50_000 })).toBeNull();
    expect(needsApproval(own)).toBeNull();
  });
});
