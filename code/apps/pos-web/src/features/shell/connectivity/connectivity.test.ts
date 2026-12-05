import { describe, expect, it } from 'vitest';

import { nextProbeDelay } from './connectivity';

describe('connectivity probe schedule (05 §C.12)', () => {
  it('probes every 3 s for the first 30 s, then every 10 s', () => {
    expect(nextProbeDelay(0)).toBe(3_000);
    expect(nextProbeDelay(27_000)).toBe(3_000);
    expect(nextProbeDelay(30_000)).toBe(10_000);
    expect(nextProbeDelay(120_000)).toBe(10_000);
  });
});
