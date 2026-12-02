import { PairingCodeResponse } from '@vp/admin-contracts';
import { describe, expect, it } from 'vitest';

import { generatePairingCode, pairingCodeHash } from './pairing-code';

describe('pairing codes (04 #75)', () => {
  it('are eight characters of the safe alphabet with a dash in the middle', () => {
    let n = 0;
    expect(generatePairingCode(() => n++)).toBe('ABCD-EFGH');
    for (let i = 0; i < 50; i += 1) {
      expect(PairingCodeResponse.shape.code.safeParse(generatePairingCode()).success).toBe(true);
    }
  });

  it('are stored as a hash that ignores the dash', () => {
    expect(pairingCodeHash('K7QM-3XTP')).toEqual(pairingCodeHash('K7QM3XTP'));
    expect(pairingCodeHash('K7QM-3XTP').toString('hex')).not.toContain('K7QM');
  });
});
