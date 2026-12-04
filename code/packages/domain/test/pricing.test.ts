import { describe, expect, it } from 'vitest';

import { costOfQtyPaise, formatQtyNumber, isBigCostChange, priceFromCost } from '../src';

describe('priceFromCost (04 §C.3)', () => {
  it('adds the margin and rounds to the nearest rupee, halves up', () => {
    expect(priceFromCost(2_800, 40)).toBe(3_900); // ₹28 + 40 % = ₹39.20 → ₹39
    expect(priceFromCost(2_500, 50)).toBe(3_800); // ₹37.50 → ₹38
    expect(priceFromCost(2_490, 0)).toBe(2_500); // ₹24.90 → ₹25
  });

  it('never goes below ₹1', () => {
    expect(priceFromCost(10, 0)).toBe(100);
  });
});

describe('isBigCostChange (04 §C.3 E3)', () => {
  it('flags a change of more than half the old cost, either way', () => {
    expect(isBigCostChange(2_000, 3_000)).toBe(false);
    expect(isBigCostChange(2_000, 3_002)).toBe(true);
    expect(isBigCostChange(2_000, 998)).toBe(true);
  });
});

describe('quantities (04 §C.5)', () => {
  it('writes milli-units as a plain number', () => {
    expect(formatQtyNumber(5_000)).toBe('5');
    expect(formatQtyNumber(2_500)).toBe('2.5');
    expect(formatQtyNumber(250)).toBe('0.25');
  });

  it('prices a quantity at a unit cost, half up to the paisa', () => {
    expect(costOfQtyPaise(2_800, 1_500)).toBe(4_200);
    expect(costOfQtyPaise(1_001, 500)).toBe(501); // 500.5 → 501
  });
});
