import { describe, expect, it } from 'vitest';

import { formatSeriesCode, fyCode } from '../src';

describe('fyCode', () => {
  it('names the April–March financial year by its two years', () => {
    expect(fyCode('2026-11-30')).toBe('2627');
    expect(fyCode('2026-04-01')).toBe('2627');
    expect(fyCode('2027-03-31')).toBe('2627');
    expect(fyCode('2027-04-01')).toBe('2728');
  });

  it('keeps two digits across a century', () => {
    expect(fyCode('2099-12-01')).toBe('9900');
    expect(fyCode('2100-01-15')).toBe('9900');
    expect(fyCode('2100-04-01')).toBe('0001');
  });

  it('refuses anything that is not a YYYY-MM-DD date', () => {
    expect(() => fyCode('30-11-2026')).toThrow(RangeError);
    expect(() => fyCode('')).toThrow(RangeError);
  });
});

describe('formatSeriesCode', () => {
  it('formats a financial-year series: key, year, zero-padded number', () => {
    expect(formatSeriesCode('VP-C', '2627', 213, 6)).toBe('VP-C-2627-000213');
    expect(formatSeriesCode('VP-R', '2627', 45, 6)).toBe('VP-R-2627-000045');
  });

  it('formats a series without a financial year', () => {
    expect(formatSeriesCode('EMP', '', 3, 3)).toBe('EMP-003');
    expect(formatSeriesCode('POS', '', 1, 2)).toBe('POS-01');
  });

  it('never cuts a number longer than the padding', () => {
    expect(formatSeriesCode('EXP', '', 12345, 4)).toBe('EXP-12345');
  });
});
