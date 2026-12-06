import { describe, expect, it } from 'vitest';

import { endedMessage } from './ended-reasons';

describe('endedMessage (05 §B.9)', () => {
  it('words a lock', () => {
    expect(endedMessage('terminal_locked')).toBe('Counter locked from the back office');
  });

  it('words every back-office action the same way', () => {
    for (const r of [
      'admin_signed_out',
      'cashier_disabled',
      'reassigned',
      'device_revoked',
      'pin_reset',
    ] as const) {
      expect(endedMessage(r)).toBe('You were signed out from the back office');
    }
  });

  it('words a takeover', () => {
    expect(endedMessage('taken_over')).toBe('Signed in on another counter');
    expect(endedMessage('signed_in_elsewhere')).toBe('Signed in on another counter');
  });

  it('shows no pill after an own sign-out, and the safe default when the reason is unknown', () => {
    expect(endedMessage('signed_out')).toBeNull();
    expect(endedMessage(null)).toBe('You were signed out from the back office');
  });
});
