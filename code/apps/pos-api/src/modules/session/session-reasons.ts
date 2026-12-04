import type { SessionEndedReason } from '@vp/api-core';

/**
 * The sign-in pill text for each way a session ends (06 §B.7). Also sent in `session.ended`, so
 * the counter shows the same words. An own sign-out shows nothing.
 */
const MESSAGES: Record<SessionEndedReason, string | null> = {
  terminal_locked: 'Counter locked from the back office',
  admin_signed_out: 'You were signed out from the back office',
  cashier_disabled: 'You were signed out from the back office',
  reassigned: 'You were signed out from the back office',
  device_revoked: 'You were signed out from the back office',
  pin_reset: 'You were signed out from the back office',
  taken_over: 'Signed in on another counter',
  signed_in_elsewhere: 'Signed in on another counter',
  signed_out: null,
};

export const sessionEndedMessage = (reason: SessionEndedReason): string | null => MESSAGES[reason];
