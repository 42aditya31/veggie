import { describe, expect, it } from 'vitest';

import { cartFingerprint } from './cart-fingerprint';

const line = { productId: 1, qtyMilli: 1500, unitPricePaise: 4000, entryMode: 'scale' as const };

describe('cartFingerprint (05 §B.7.5)', () => {
  it('is the same for the same cart and differs when anything changes', () => {
    const a = cartFingerprint('9833344556', [line], 'cash');
    expect(cartFingerprint('9833344556', [{ ...line }], 'cash')).toBe(a);
    expect(cartFingerprint('9833344556', [{ ...line, qtyMilli: 1501 }], 'cash')).not.toBe(a);
    expect(cartFingerprint('9833344557', [line], 'cash')).not.toBe(a);
    expect(cartFingerprint('9833344556', [line], 'upi')).not.toBe(a);
  });
});
