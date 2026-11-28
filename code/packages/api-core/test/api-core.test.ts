import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { defineEndpoint, ERROR_CODES, ErrorEnvelope, isErrorCode, toFastifyPath } from '../src';

describe('ErrorEnvelope', () => {
  it('parses the 02 §8.2 example', () => {
    const body = {
      error: {
        code: 'BILL_REVISION_CONFLICT',
        message: 'This bill changed on another counter. Showing the latest.',
        requestId: '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10',
        details: { currentRev: 3 },
      },
    };
    expect(ErrorEnvelope.parse(body)).toEqual(body);
  });

  it('rejects a code that is not UPPER_SNAKE_CASE', () => {
    const result = ErrorEnvelope.safeParse({
      error: { code: 'notFound', message: 'x', requestId: 'r' },
    });
    expect(result.success).toBe(false);
  });
});

describe('ERROR_CODES', () => {
  it('maps generic codes to the 13 §5.1 statuses', () => {
    expect(ERROR_CODES.VALIDATION_FAILED).toBe(400);
    expect(ERROR_CODES.BUSY_RETRY).toBe(503);
    expect(isErrorCode('INTERNAL')).toBe(true);
    expect(isErrorCode('toString')).toBe(false);
  });
});

describe('endpoint helpers', () => {
  it('keeps the descriptor unchanged', () => {
    const contract = defineEndpoint({
      method: 'GET',
      path: '/api/pos/v1/bills/{billNo}',
      request: { params: z.object({ billNo: z.string() }) },
      response: { 200: z.object({ ok: z.boolean() }) },
      errors: ['NOT_FOUND'],
      auth: 'session',
    });
    expect(contract.method).toBe('GET');
  });

  it('converts {param} placeholders to Fastify syntax', () => {
    expect(toFastifyPath('/api/pos/v1/bills/{billNo}/edits')).toBe(
      '/api/pos/v1/bills/:billNo/edits',
    );
  });
});
