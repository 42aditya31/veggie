import { isApiError } from './api-error';

/**
 * Automatic retries per endpoint class (05 §B.7.4): reads and idempotent commands retry on no
 * answer, BUSY_RETRY and 5xx. 4xx, aborts and contract drift never retry. Credential requests
 * (pairing, sign-in) never retry at all: their hooks do not use these predicates.
 */
function isTransient(error: unknown): boolean {
  if (!isApiError(error)) return false;
  if (error.code === 'NETWORK' || error.code === 'TIMEOUT' || error.code === 'BUSY_RETRY')
    return true;
  return error.status >= 500;
}

export const isRetryableRead = isTransient;
/** Sale (same `txn`), edits and reprints (same `Idempotency-Key`). */
export const isRetryableCommand = isTransient;

/** TanStack `retry`: two retries for a transient read failure (05 §B.6.1). */
export const queryRetry = (failureCount: number, error: unknown): boolean =>
  isRetryableRead(error) && failureCount < 2;

/** TanStack `retryDelay`: 500 ms, then 1500 ms. */
export const queryRetryDelay = (attempt: number): number => [500, 1500][attempt] ?? 1500;
