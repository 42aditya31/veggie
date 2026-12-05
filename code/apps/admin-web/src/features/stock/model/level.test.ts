import { describe, expect, it } from 'vitest';

import { isLow, levelPct } from './level';

describe('stock level bar (03 C.8)', () => {
  it('is on-hand ÷ 50 kg for weighed items, ÷ 30 otherwise, clamped 2–100 %', () => {
    expect(levelPct(18_500, 'kg')).toBe(37);
    expect(levelPct(250, 'g')).toBe(2);
    expect(levelPct(15_000, 'piece')).toBe(50);
    expect(levelPct(90_000, 'kg')).toBe(100);
    expect(levelPct(-2_000, 'kg')).toBe(2);
  });

  it('is low at 3 or less, zero and negative included', () => {
    expect(isLow(3_000)).toBe(true);
    expect(isLow(-1)).toBe(true);
    expect(isLow(3_001)).toBe(false);
  });
});
