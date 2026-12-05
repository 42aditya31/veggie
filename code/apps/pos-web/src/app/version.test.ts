import { describe, expect, it } from 'vitest';

import { compareVersions } from './version';

describe('compareVersions (05 §B.14)', () => {
  it('compares dot-separated integers, not strings', () => {
    expect(compareVersions('2026.12.5', '2026.12.10')).toBeLessThan(0);
    expect(compareVersions('2026.12.10', '2026.12.5')).toBeGreaterThan(0);
    expect(compareVersions('2026.12.5', '2026.12.5')).toBe(0);
    expect(compareVersions('2026.12', '2026.12.0')).toBe(0);
    expect(compareVersions('0.0.0', '2026.12.1')).toBeLessThan(0);
  });
});
