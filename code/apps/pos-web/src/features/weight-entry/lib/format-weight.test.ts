import { describe, expect, it } from 'vitest';

import { formatWeight3 } from './format-weight';

describe('formatWeight3 (05 §D.2)', () => {
  it('always shows 3 decimals in kg, never negative', () => {
    expect(formatWeight3(1235)).toBe('1.235');
    expect(formatWeight3(120)).toBe('0.120');
    expect(formatWeight3(0)).toBe('0.000');
    expect(formatWeight3(-4)).toBe('0.000');
  });
});
