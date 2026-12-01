import { appError } from '@vp/server-core';

/** Admin error factories with their exact copy (04 §C.0.3, 13 §5.1). Status comes from the registry. */

export const unauthenticated = () =>
  appError('UNAUTHENTICATED', 'Your session ended. Sign in again.');

export const forbidden = () => appError('FORBIDDEN', "You don't have access to this.");

export const invalidCredentials = () =>
  appError('INVALID_CREDENTIALS', 'Wrong mobile number or PIN. Try again.');

export const loginLocked = (until: Date) =>
  appError('LOCKED', 'Too many tries. Wait 15 minutes and try again.', {
    until: until.toISOString(),
  });

export const rateLimited = () =>
  appError('RATE_LIMITED', 'Too many requests. Wait a minute and try again.');

/** A rule needing stored data failed on one field: same envelope as a Zod failure (04 §B.6). */
export const fieldInvalid = (field: string, message: string) =>
  appError('VALIDATION_FAILED', message, { fieldErrors: { [field]: message } });

/** Missing or malformed `If-Match` (04 §C.0.1). */
export const ifMatchRequired = () => fieldInvalid('headers.if-match', 'Refresh and try again.');

/** Stale `If-Match`: the client shows `current` (04 §C.0.1). */
export const preconditionFailed = (current: Record<string, unknown>) =>
  appError('PRECONDITION_FAILED', 'Updated elsewhere. Showing the latest.', { current });

export const wrongPin = () => appError('WRONG_PIN', 'Wrong PIN. Try again.');

export const duplicateCashierPin = () =>
  appError('DUPLICATE_CASHIER_PIN', 'Pick a different PIN. Another cashier uses it.');
