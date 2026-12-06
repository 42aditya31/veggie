import { describe, expect, it } from 'vitest';

import { pageHeightMm, pageRule } from './page-size';

describe('receipt page length (05 §D.5 step 4)', () => {
  it('is the receipt height in mm, rounded up, plus 4 mm', () => {
    expect(pageHeightMm(96)).toBe(30); // 25.4 + 4 → ceil
    expect(pageHeightMm(378)).toBe(105); // 100.01 mm → 101 + 4
  });

  it('writes a custom @page as long as the receipt', () => {
    expect(pageRule('80', 378)).toBe('@page { size: 80mm 105mm; margin: 0 }');
  });
});
