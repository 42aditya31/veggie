import { freeText, LoginRequest } from '@vp/admin-contracts';

import type { NewPinQuestion } from './prompt';

/** The same rules and copy as the screens: names up to 80 characters (04 §B.5, #84). */
export const FullName = freeText(1, 80, 'Enter the full name.');

/** Typed with spaces or "+91", kept as the last 10 digits, like the sign-in form (04 #1). */
export const MobileNumberInput = LoginRequest.shape.mobile;

export const MOBILE_HINT = 'Enter a 10-digit mobile number. Use --mobile <mobile number>.';

/** Back-office PINs have 6 digits (OD-03). */
export const ownerPinQuestion = (first: string, again: string): NewPinQuestion => ({
  first,
  again,
  pattern: /^\d{6}$/,
  invalid: 'Enter your 6-digit PIN.',
});

/** The owner approval PIN has 4 digits (OD-36, 04 #89). */
export const APPROVAL_PIN_QUESTION: NewPinQuestion = {
  first: 'Owner approval PIN (4 digits, approves bill edits at the counter): ',
  again: 'Type the approval PIN again: ',
  pattern: /^\d{4}$/,
  invalid: 'PIN must be 4 digits.',
};
