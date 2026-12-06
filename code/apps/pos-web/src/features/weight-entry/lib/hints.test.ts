import { describe, expect, it } from 'vitest';

import { gramsHint, stockWarning } from './hints';

describe('weight entry hints (05 §C.4.3)', () => {
  it('asks about grams when a kg entry is 50 or more', () => {
    expect(gramsHint('kg', '250')).toBe('Did you mean 250 g? Tap to switch to grams.');
    expect(gramsHint('kg', '49.9')).toBeNull();
    expect(gramsHint('g', '250')).toBeNull();
  });

  it('warns when the line would take stock below zero, with what is left after the cart', () => {
    const tomato = { unit: 'kg' as const, trackStock: true, onHandMilli: 2_000 };
    expect(stockWarning(tomato, 500, 1_000)).toBeNull();
    expect(stockWarning(tomato, 500, 2_000)).toBe(
      'Stock shows 1.5 kg. Sell anyway? Enter adds it and flags a count check.',
    );
    expect(stockWarning({ ...tomato, trackStock: false, onHandMilli: null }, 0, 5_000)).toBeNull();
    expect(stockWarning(tomato, 0, 0)).toBeNull();
  });
});
