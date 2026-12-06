import { Txn } from '@vp/pos-contracts';
import { describe, expect, it } from 'vitest';

import { newTxn } from './txn';

describe('newTxn (05 §B.5.3)', () => {
  it('matches the server pattern for 10 000 values', () => {
    for (let i = 0; i < 10_000; i += 1) {
      expect(Txn.safeParse(newTxn('POS-01')).success).toBe(true);
    }
  });

  it('is terminal-time-random4', () => {
    expect(
      newTxn(
        'POS-02',
        () => 1_764_000_000_000,
        () => [0, 1, 2, 35],
      ),
    ).toBe(`POS-02-${(1_764_000_000_000).toString(36)}-012z`);
  });
});
