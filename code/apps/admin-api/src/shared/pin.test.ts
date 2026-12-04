import { describe, expect, it } from 'vitest';

import { generatePin } from './pin';

describe('generatePin (04 §E.6)', () => {
  it('gives the number of digits asked for, zero-padded', () => {
    expect(generatePin(6, () => 42)).toBe('000042');
    expect(generatePin(4, () => 7)).toBe('0007');
    expect(generatePin(6, () => 999_999)).toBe('999999');
  });

  it('draws from the whole range with crypto.randomInt', () => {
    const calls: [number, number][] = [];
    generatePin(6, (min, max) => {
      calls.push([min, max]);
      return 0;
    });
    expect(calls).toEqual([[0, 1_000_000]]);
    for (let i = 0; i < 50; i += 1) expect(generatePin(4)).toMatch(/^\d{4}$/);
  });
});
