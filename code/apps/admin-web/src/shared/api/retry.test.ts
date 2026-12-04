import { describe, expect, it } from 'vitest';

import { ApiError } from './api-error';
import { isRetryable, retryDelay } from './retry';

const err = (status: number, code: string) =>
  new ApiError({ status, code, message: 'x', requestId: null });

describe('retry policy (03 B.10.2)', () => {
  it.each([
    [0, 'NETWORK'],
    [500, 'INTERNAL'],
    [503, 'BUSY_RETRY'],
  ])('retries %i %s twice', (status, code) => {
    expect(isRetryable(0, err(status, code))).toBe(true);
    expect(isRetryable(1, err(status, code))).toBe(true);
    expect(isRetryable(2, err(status, code))).toBe(false);
  });

  it.each([
    [400, 'VALIDATION_FAILED'],
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'DAY_ALREADY_CLOSED'],
    [412, 'PRECONDITION_FAILED'],
    [422, 'PRICE_ABOVE_MRP'],
    [423, 'LOCKED'],
    [429, 'RATE_LIMITED'],
  ])('never retries %i %s', (status, code) => {
    expect(isRetryable(0, err(status, code))).toBe(false);
  });

  it('never retries a contract mismatch or a non-API error', () => {
    expect(isRetryable(0, err(200, 'CONTRACT_MISMATCH'))).toBe(false);
    expect(isRetryable(0, new Error('boom'))).toBe(false);
  });

  it('backs off 500 ms then 1,500 ms plus up to 250 ms jitter', () => {
    expect(retryDelay(0)).toBe(500);
    for (let i = 0; i < 20; i += 1) {
      const d = retryDelay(1);
      expect(d).toBeGreaterThanOrEqual(1500);
      expect(d).toBeLessThanOrEqual(1750);
    }
  });
});
