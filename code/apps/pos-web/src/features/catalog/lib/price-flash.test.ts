import { describe, expect, it } from 'vitest';

import { shouldFlash } from './price-flash';

describe('price flash (05 §C.3.5)', () => {
  it('flashes within 2.5 s of the change on the server clock', () => {
    const changed = '2026-11-28T05:09:58.000Z';
    const at = Date.parse('2026-11-28T05:10:00.000Z');
    expect(shouldFlash(changed, at, 0)).toBe(true);
    expect(shouldFlash(changed, at + 600, 0)).toBe(false);
    // A counter clock 10 s fast is corrected by the offset.
    expect(shouldFlash(changed, at + 10_000, -10_000)).toBe(true);
    expect(shouldFlash(null, at, 0)).toBe(false);
  });
});
