import { describe, expect, it } from 'vitest';

import { splitLine } from './split-line';

const pay = (
  net: { mode: 'cash' | 'upi' | 'credit'; amountPaise: number }[],
  changePaise: number | null,
) => ({ net, changePaise });

describe('sale complete split line (05 §C.7, [Confirmed] L638)', () => {
  it('cash, with the change to return', () => {
    expect(splitLine(pay([{ mode: 'cash', amountPaise: 24_800 }], 25_200))).toBe(
      'Cash ₹248 · Return ₹252',
    );
    expect(splitLine(pay([{ mode: 'cash', amountPaise: 24_800 }], 0))).toBe('Cash ₹248');
  });

  it('UPI, and cash + UPI', () => {
    expect(splitLine(pay([{ mode: 'upi', amountPaise: 24_800 }], null))).toBe('UPI ₹248');
    expect(
      splitLine(
        pay(
          [
            { mode: 'cash', amountPaise: 20_000 },
            { mode: 'upi', amountPaise: 4_800 },
          ],
          0,
        ),
      ),
    ).toBe('Cash ₹200 + UPI ₹48');
  });

  it('leaves out a zero part', () => {
    expect(
      splitLine(
        pay(
          [
            { mode: 'cash', amountPaise: 24_800 },
            { mode: 'upi', amountPaise: 0 },
          ],
          0,
        ),
      ),
    ).toBe('Cash ₹248');
  });
});
