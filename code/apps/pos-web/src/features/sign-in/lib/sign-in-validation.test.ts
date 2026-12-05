import { describe, expect, it } from 'vitest';

import { signInError } from './sign-in-validation';

const free = { status: 'free' as const };

describe('signInError (05 §C.2.6)', () => {
  it('checks counter, lock, name and PIN in that order', () => {
    expect(signInError({ terminal: null, cashierCode: null, pinLength: 0 })).toBe('Pick a counter');
    expect(signInError({ terminal: { status: 'locked' }, cashierCode: null, pinLength: 0 })).toBe(
      'This counter is locked by the owner',
    );
    expect(signInError({ terminal: free, cashierCode: null, pinLength: 4 })).toBe('Pick your name');
    expect(signInError({ terminal: free, cashierCode: 'CSH-001', pinLength: 3 })).toBe(
      'Enter your 4-digit PIN',
    );
    expect(signInError({ terminal: free, cashierCode: 'CSH-001', pinLength: 4 })).toBeNull();
  });
});
