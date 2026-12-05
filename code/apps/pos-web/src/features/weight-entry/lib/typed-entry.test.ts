import { describe, expect, it } from 'vitest';

import { appendEntry, parseDecimalToMilli, parseRupeesToPaise } from './typed-entry';

describe('typed entry (05 §B.10, §B.13.3)', () => {
  it('parses decimals to milli from the string, half up on the 4th decimal', () => {
    expect(parseDecimalToMilli('1.25')).toBe(1250);
    expect(parseDecimalToMilli('0.2505')).toBe(251);
    expect(parseDecimalToMilli('0.2504')).toBe(250);
    expect(parseDecimalToMilli('5')).toBe(5000);
    expect(parseDecimalToMilli('.5')).toBe(500);
    expect(parseDecimalToMilli('2.')).toBe(2000);
    expect(parseDecimalToMilli('0.1')).toBe(100);
  });

  it('gives null for nothing to parse', () => {
    expect(parseDecimalToMilli('')).toBeNull();
    expect(parseDecimalToMilli('.')).toBeNull();
  });

  it('parses rupees to paise, half up on the 3rd decimal', () => {
    expect(parseRupeesToPaise('25')).toBe(2500);
    expect(parseRupeesToPaise('24.96')).toBe(2496);
    expect(parseRupeesToPaise('24.965')).toBe(2497);
    expect(parseRupeesToPaise('')).toBeNull();
  });

  it('appends at most 7 characters and ignores a second "."', () => {
    expect(appendEntry('1.2', '.')).toBe('1.2');
    expect(appendEntry('1234567', '8')).toBe('1234567');
    expect(appendEntry('', '.')).toBe('.');
    expect(appendEntry('12', '5')).toBe('125');
  });
});
