import { describe, expect, it } from 'vitest';

import { LoginRequest } from '../src';

const firstMessage = (input: unknown): string | undefined =>
  LoginRequest.safeParse(input).error?.issues[0]?.message;

// 04 §C.1 #1 and 03 §C.4.1: the server and the sign-in card show the same messages, in this order.
describe('LoginRequest', () => {
  it('accepts a mobile typed with +91 and spaces', () => {
    expect(LoginRequest.parse({ mobile: '+91 98200 12345', pin: '123456' }).mobile).toBe(
      '9820012345',
    );
  });

  it('rejects a short or non-Indian mobile with the product message', () => {
    for (const mobile of ['98200 1234', '5820012345', '', 'abcdefghij']) {
      expect(firstMessage({ mobile, pin: '123456' }), mobile).toBe(
        'Enter a 10-digit mobile number.',
      );
    }
    expect(firstMessage({ pin: '123456' })).toBe('Enter a 10-digit mobile number.');
  });

  it('rejects a PIN that is not exactly 6 digits', () => {
    for (const pin of ['12345', '1234567', '12a456', '']) {
      expect(firstMessage({ mobile: '9820012345', pin }), pin).toBe('Enter your 6-digit PIN.');
    }
    expect(firstMessage({ mobile: '9820012345' })).toBe('Enter your 6-digit PIN.');
  });

  it('reports the mobile before the PIN when both are wrong', () => {
    expect(firstMessage({ mobile: '123', pin: '1' })).toBe('Enter a 10-digit mobile number.');
  });
});
