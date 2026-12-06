import { describe, expect, it } from 'vitest';

import { createStability } from './stability';

describe('steadiness (05 §D.2)', () => {
  it('is steady at once with the ST token', () => {
    const s = createStability();
    expect(s.push(1235, true)).toBe(true);
  });

  it('is steady after 3 readings within 2 g of the newest', () => {
    const s = createStability();
    expect(s.push(1000, false)).toBe(false);
    expect(s.push(1001, false)).toBe(false);
    expect(s.push(1000, false)).toBe(true);
    expect(s.push(1010, false)).toBe(false);
  });

  it('markUnstable makes the next 3 readings qualify again', () => {
    const s = createStability();
    s.push(500, false);
    s.push(500, false);
    expect(s.push(500, false)).toBe(true);
    s.reset();
    expect(s.push(500, false)).toBe(false);
    expect(s.push(500, false)).toBe(false);
    expect(s.push(500, false)).toBe(true);
  });
});
