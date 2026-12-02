import { describe, expect, it } from 'vitest';

import { formatInr, formatRupeesPlain } from '../src';

describe('formatInr (07 §4 money)', () => {
  it('shows whole rupees with Indian digit grouping', () => {
    expect(formatInr(400_000)).toBe('₹4,000');
    expect(formatInr(10_000_000)).toBe('₹1,00,000');
    expect(formatInr(0)).toBe('₹0');
  });

  it('shows paise only when there are some, or when asked for 2 decimals', () => {
    expect(formatInr(83_450)).toBe('₹834.50');
    expect(formatInr(400_000, { decimals: 2 })).toBe('₹4,000.00');
  });
});

describe('formatRupeesPlain (04 #57 export amounts)', () => {
  it('writes plain rupees, with paise only when there are some', () => {
    expect(formatRupeesPlain(980_000)).toBe('9800');
    expect(formatRupeesPlain(980_050)).toBe('9800.50');
    expect(formatRupeesPlain(5)).toBe('0.05');
    expect(formatRupeesPlain(0)).toBe('0');
    expect(formatRupeesPlain(-6_000)).toBe('-60');
  });

  it('refuses a fraction of a paisa', () => {
    expect(() => formatRupeesPlain(1.5)).toThrow(RangeError);
  });
});
