import { describe, expect, it } from 'vitest';

import { upiPayload } from './upi-payload';

describe('UPI payload (05 §C.6.4, OD-15)', () => {
  it('builds upi://pay with the encoded id, shop name and 2-decimal amount', () => {
    expect(
      upiPayload({ upiId: 'veggiepoint@okaxis', shopName: 'Veggie Point', totalPaise: 24_800 }),
    ).toBe('upi://pay?pa=veggiepoint%40okaxis&pn=Veggie%20Point&am=248.00&cu=INR');
    expect(upiPayload({ upiId: 'a@b', shopName: 'X', totalPaise: 5 })).toBe(
      'upi://pay?pa=a%40b&pn=X&am=0.05&cu=INR',
    );
  });
});
