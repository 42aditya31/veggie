import { describe, expect, it } from 'vitest';

import { appendMobileDigit, displayMobile, isValidMobile } from './mobile-entry';

describe('mobile entry (05 §C.5)', () => {
  it('drops leading zeros and keeps 10 digits', () => {
    expect(appendMobileDigit('', '0')).toBe('');
    expect(appendMobileDigit('98333', '4')).toBe('983334');
    expect(appendMobileDigit('9833344556', '7')).toBe('9833344556');
  });

  it('pads with dots and groups 5 + 5', () => {
    expect(displayMobile('')).toBe('····· ·····');
    expect(displayMobile('9833344')).toBe('98333 44···');
    expect(displayMobile('9833344556')).toBe('98333 44556');
  });

  it('accepts 10 digits starting with 6 to 9', () => {
    expect(isValidMobile('9833344556')).toBe(true);
    expect(isValidMobile('5833344556')).toBe(false);
    expect(isValidMobile('983334455')).toBe(false);
  });
});
