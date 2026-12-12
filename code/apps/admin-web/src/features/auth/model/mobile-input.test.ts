import { describe, expect, it } from 'vitest';

import { limitMobileDigits } from './mobile-input';

describe('limitMobileDigits (03 C.4.1: accepts spaces/+91, a 10-digit mobile)', () => {
  it.each(['', '98200', '98200 12345', '9820012345', '+91 98200-12345', '+919820012345', '+9'])(
    'keeps %j as typed',
    (typed) => {
      expect(limitMobileDigits(typed)).toBe(typed);
    },
  );

  it.each([
    ['9909779160000', '9909779160'],
    ['98200 12345 6', '98200 12345 '],
    ['+91 98200 12345 99', '+91 98200 12345 '],
    ['+9198200123456', '+919820012345'],
    ['91 98200 12345', '91 98200 123'],
  ])('stops %j at the last allowed digit', (typed, kept) => {
    expect(limitMobileDigits(typed)).toBe(kept);
  });
});
