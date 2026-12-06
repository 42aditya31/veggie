import { describe, expect, it } from 'vitest';

import { formatMobile, normaliseMobile } from '../src';

describe('normaliseMobile', () => {
  it('keeps a plain 10-digit number as it is', () => {
    expect(normaliseMobile('9820012345')).toBe('9820012345');
  });

  it('drops spaces, dashes and the +91 prefix', () => {
    expect(normaliseMobile('+91 98200 12345')).toBe('9820012345');
    expect(normaliseMobile('+91-98200-12345')).toBe('9820012345');
    expect(normaliseMobile(' 98200 12345 ')).toBe('9820012345');
  });

  it('keeps the last 10 digits of a longer input (leading 0 or 91)', () => {
    expect(normaliseMobile('09820012345')).toBe('9820012345');
    expect(normaliseMobile('919820012345')).toBe('9820012345');
  });

  it('returns the digits it has when there are fewer than 10', () => {
    expect(normaliseMobile('98200 123')).toBe('98200123');
    expect(normaliseMobile('')).toBe('');
    expect(normaliseMobile('abc')).toBe('');
  });
});

describe('formatMobile (05 §B.13.3)', () => {
  it('writes +91 and splits the 10 digits 5 + 5', () => {
    expect(formatMobile('9833344556')).toBe('+91 98333 44556');
  });

  it('formats from any typed form', () => {
    expect(formatMobile('+91 98333-44556')).toBe('+91 98333 44556');
  });
});
