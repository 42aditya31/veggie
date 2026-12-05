import { isApiError } from './api-error';

const MAX_RETRIES = 2;

/** GET retry rule (03 B.10.2): only offline or 5xx, at most twice, never a 4xx. */
export function isRetryable(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_RETRIES || !isApiError(error)) return false;
  return error.code === 'NETWORK' || error.status >= 500;
}

/** 500 ms, then 1,500 ms plus 0–250 ms jitter. */
export function retryDelay(attempt: number): number {
  return attempt === 0 ? 500 : 1500 + Math.round(Math.random() * 250);
}
