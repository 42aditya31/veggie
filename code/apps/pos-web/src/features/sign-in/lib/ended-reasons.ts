import type { SessionEndedReason } from '@vp/api-core';

const BACK_OFFICE = 'You were signed out from the back office';

const MESSAGES: Record<SessionEndedReason, string | null> = {
  terminal_locked: 'Counter locked from the back office', // [Confirmed]
  admin_signed_out: BACK_OFFICE,
  cashier_disabled: BACK_OFFICE,
  reassigned: BACK_OFFICE,
  device_revoked: BACK_OFFICE,
  pin_reset: BACK_OFFICE,
  taken_over: 'Signed in on another counter', // [Decision] 02 §6.3
  signed_in_elsewhere: 'Signed in on another counter',
  signed_out: null, // own sign-out: no pill (W2)
};

/** The sign-in pill for a session that ended (05 §B.9); unknown reasons get the safe default. */
export function endedMessage(reason: SessionEndedReason | null): string | null {
  return reason === null ? BACK_OFFICE : MESSAGES[reason];
}
