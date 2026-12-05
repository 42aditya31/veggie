import { describe, expect, it } from 'vitest';

import { isLowStock, qtyLabel, stockLabel } from './stock-label';

describe('stock label (05 §C.3.5, POS v3 qtyLabel)', () => {
  it('is empty for untracked products', () => {
    expect(stockLabel('kg', null)).toBeNull();
  });

  it('says Stock 0 at or below zero', () => {
    expect(stockLabel('kg', 0)).toBe('Stock 0');
    expect(stockLabel('piece', -2000)).toBe('Stock 0');
  });

  it('trims weights like the design: 18.5 kg, 500 g; counts with the unit label', () => {
    expect(stockLabel('kg', 18_500)).toBe('18.5 kg');
    expect(stockLabel('g', 500)).toBe('500 g');
    expect(stockLabel('dozen', 20_000)).toBe('20 dozen');
    expect(qtyLabel('packet', 3_000)).toBe('3 pkt');
  });

  it('is low at 2 units or less', () => {
    expect(isLowStock(2_000)).toBe(true);
    expect(isLowStock(2_001)).toBe(false);
  });
});
