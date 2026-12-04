import { INTERNAL_ERROR_MESSAGE, type SessionEndedReason } from '@vp/api-core';
import { appError } from '@vp/server-core';

import { sessionEndedMessage } from '@/modules/session/session-reasons';

/**
 * POS error factories with their exact copy (06 §D.3). [Confirmed] strings are byte-identical to
 * the product docs; [Decision] ones are the spec's new copy (PB-OQ-12).
 */

/** A rule needing stored data failed on one field: same envelope as a Zod failure (06 §B.5). */
export const fieldInvalid = (field: string, message: string) =>
  appError('VALIDATION_FAILED', message, { fieldErrors: { [field]: message } });

export const unauthenticated = () =>
  appError('UNAUTHENTICATED', 'Your session ended. Sign in again.');

export const sessionEnded = (reason: SessionEndedReason) =>
  appError('SESSION_ENDED', sessionEndedMessage(reason) ?? 'Your session ended. Sign in again.', {
    reason,
  });

export const deviceNotPaired = () =>
  appError('DEVICE_NOT_PAIRED', 'This device is not paired with a counter.');

export const forbidden = () => appError('FORBIDDEN', "You don't have access to this.");

export const notFound = (message = 'Not found.') => appError('NOT_FOUND', message);
export const billNotFound = () => notFound('Bill not found');

export const rateLimited = () =>
  appError('RATE_LIMITED', 'Too many requests. Wait a minute and try again.');

export const busyRetry = () => appError('BUSY_RETRY', INTERNAL_ERROR_MESSAGE);

export const pairingCodeInvalid = () =>
  appError('PAIRING_CODE_INVALID', 'This code is wrong or has expired. Ask for a new code.');

/** Sign-in (06 §C.3), in the confirmed order. */
export const SIGN_IN_MESSAGES = {
  pickCounter: 'Pick a counter',
  pickName: 'Pick your name',
  enterPin: 'Enter your 4-digit PIN',
} as const;

export const terminalNotPaired = (terminalName: string) =>
  appError('TERMINAL_NOT_PAIRED', `This device is paired with ${terminalName}.`);

export const terminalLocked = () =>
  appError('TERMINAL_LOCKED', 'This counter is locked by the owner');

export const terminalAssignedToOther = (shortName: string) =>
  appError(
    'TERMINAL_ASSIGNED_TO_OTHER',
    `This counter is assigned to ${shortName}. Ask the manager.`,
  );

export const pinLocked = (until: Date) =>
  appError('LOCKED', 'Too many tries. Wait 5 minutes or ask the manager.', {
    until: until.toISOString(),
  });

export const wrongPin = () => appError('WRONG_PIN', 'Wrong PIN. Try again.');

/** Sales (06 §C.7). */
export const txnInvalid = () =>
  fieldInvalid('txn', 'Something is wrong with this payment. Open payment again.');

export const productUnavailable = (name: string, productId: number) =>
  appError('PRODUCT_UNAVAILABLE', `${name} is out of stock`, { productId });

export const priceChanged = (name: string, productId: number, currentPricePaise: number) =>
  appError('PRICE_CHANGED', `Price of ${name} changed. Check the bill.`, {
    productId,
    currentPricePaise,
  });

export const paymentMismatch = (totalPaise: number) =>
  appError('PAYMENT_MISMATCH', "Payment doesn't match the total.", { totalPaise });

export const billTotalZero = () =>
  appError('BILL_TOTAL_ZERO', 'Bill total is ₹0. Add an item or remove this one.');

export const idempotencyKeyReused = () =>
  appError(
    'IDEMPOTENCY_KEY_REUSED',
    'This request was already used for something else. Try again.',
  );

/** The `Idempotency-Key` plugin's copy (06 §D.4). */
export const IDEMPOTENCY_MESSAGES = {
  missingKey: 'Something went wrong. Try again.',
  reused: 'This request was already used for something else. Try again.',
  inProgress: 'This request is still being saved. Try again in a moment.',
};

/** Bills and edits (06 §C.8, §C.11). */
export const billHasCustomer = () =>
  appError('BILL_HAS_CUSTOMER', 'This bill already has a customer number.');

export const billAlreadyVoided = () => appError('BILL_ALREADY_VOIDED', 'Voided · cannot edit');

export const billRevisionConflict = (bill: unknown) =>
  appError('BILL_REVISION_CONFLICT', 'This bill changed on another counter. Showing the latest.', {
    bill,
  });

export const editNoChange = () => appError('EDIT_NO_CHANGE', 'No changes yet');

export const editAddsItem = () =>
  appError('EDIT_ADDS_ITEM', "New items can't be added to a saved bill.");

export const settlementModeRequired = () =>
  appError('SETTLEMENT_MODE_REQUIRED', 'Pick Refund by or Collect by.');

export const settlementModeNotAllowed = () =>
  appError('SETTLEMENT_MODE_NOT_ALLOWED', 'Udhaar is only for bills that used udhaar.');

export const approvalRequired = (details: {
  reason: string;
  reasonText: string;
  approverNames: string[];
}) => appError('APPROVAL_REQUIRED', `${details.reasonText}. Ask a manager.`, details);

export const approvalPinInvalid = () => appError('APPROVAL_PIN_INVALID', 'Wrong PIN');
