import { describe, expect, it } from 'vitest';

import { formatQty } from '../src';

describe('formatQty (pos/pages/billing.md "Quantity display", S253)', () => {
  it('shows a weighed quantity under 1 kg in grams', () => {
    expect(formatQty('kg', 250)).toBe('250 g');
    expect(formatQty('g', 999)).toBe('999 g');
    expect(formatQty('kg', 5)).toBe('5 g');
  });

  it('shows 1 kg and more with 3 decimals in kg', () => {
    expect(formatQty('kg', 1_000)).toBe('1.000 kg');
    expect(formatQty('kg', 1_250)).toBe('1.250 kg');
    expect(formatQty('g', 12_005)).toBe('12.005 kg');
  });

  it('shows counted quantities in whole units with the unit label', () => {
    expect(formatQty('piece', 2_000)).toBe('2 pc');
    expect(formatQty('packet', 3_000)).toBe('3 pkt');
    expect(formatQty('bunch', 1_000)).toBe('1 bunch');
    expect(formatQty('dozen', 12_000)).toBe('12 dozen');
  });

  it('refuses a quantity that is not a whole number of milli-units', () => {
    expect(() => formatQty('kg', 1.5)).toThrow(RangeError);
  });
});
