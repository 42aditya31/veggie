import { describe, expect, it } from 'vitest';

import { fitScale } from './use-fit-scale';

describe('fitScale (05 §B.12)', () => {
  it('never scales above 1', () => {
    expect(fitScale(2560, 1440)).toBe(1);
    expect(fitScale(1382, 784)).toBe(1);
  });

  it('fits the smaller side with an 8 px margin each way', () => {
    expect(fitScale(1024 + 16, 2000)).toBeCloseTo(1024 / 1366);
    expect(fitScale(3000, 600 + 16)).toBeCloseTo(600 / 768);
  });
});
