import { describe, expect, it } from 'vitest';

import { ApiError } from './api-error';
import { isRetryableCommand, isRetryableRead, queryRetry, queryRetryDelay } from './retry';

const err = (status: number, code: string) =>
  new ApiError({ status, code, message: 'm', requestId: null });

describe('retry policy (05 §B.7.4)', () => {
  it('retries reads on network, timeout, BUSY_RETRY and 5xx', () => {
    for (const e of [
      err(0, 'NETWORK'),
      err(0, 'TIMEOUT'),
      err(503, 'BUSY_RETRY'),
      err(502, 'INTERNAL'),
    ]) {
      expect(isRetryableRead(e)).toBe(true);
      expect(isRetryableCommand(e)).toBe(true);
    }
  });

  it('never retries 4xx, aborts or contract drift', () => {
    for (const e of [
      err(422, 'WRONG_PIN'),
      err(429, 'RATE_LIMITED'),
      err(0, 'ABORTED'),
      err(200, 'BAD_RESPONSE'),
      new Error('x'),
    ]) {
      expect(isRetryableRead(e)).toBe(false);
      expect(isRetryableCommand(e)).toBe(false);
    }
  });

  it('lets TanStack retry a read twice, after 500 ms then 1500 ms', () => {
    expect(queryRetry(0, err(0, 'NETWORK'))).toBe(true);
    expect(queryRetry(1, err(0, 'NETWORK'))).toBe(true);
    expect(queryRetry(2, err(0, 'NETWORK'))).toBe(false);
    expect(queryRetry(0, err(422, 'WRONG_PIN'))).toBe(false);
    expect([queryRetryDelay(0), queryRetryDelay(1), queryRetryDelay(5)]).toEqual([500, 1500, 1500]);
  });
});
