import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  defineEndpoint,
  ERROR_CODES,
  ErrorEnvelope,
  EVENT_PAYLOADS,
  isErrorCode,
  MobileNumber,
  toFastifyPath,
} from '../src';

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

  it('registers every Admin business code with its 04 §C.0.3 status', () => {
    const admin = {
      INVALID_CREDENTIALS: 401,
      IDEMPOTENCY_KEY_REUSED: 409,
      PRICE_ABOVE_MRP: 422,
      MRP_BELOW_PRICE: 422,
      PRODUCT_TRACKED: 422,
      PRODUCT_NOT_TRACKED: 422,
      PRODUCT_ARCHIVED: 409,
      UDHAAR_AMOUNT_INVALID: 422,
      DAY_ALREADY_CLOSED: 409,
      DAY_NOT_CLOSED: 409,
      DAY_CLOSE_REASON_REQUIRED: 422,
      SALARY_ALREADY_PAID: 422,
      SALARY_EXCEEDS_REMAINING: 422,
      ADVANCE_EXCEEDS_SALARY: 422,
      EMPLOYEE_INACTIVE: 422,
      NO_OPEN_PAY_PERIOD: 409,
      PAY_PERIOD_EXISTS: 409,
      EMI_OUT_OF_RANGE: 422,
      DUPLICATE_EMPLOYEE_MOBILE: 409,
      EMPLOYEE_ALREADY_HAS_LOGIN: 409,
      DUPLICATE_CASHIER_NAME: 409,
      DUPLICATE_CASHIER_PIN: 409,
      CASHIER_PIN_CONFLICT: 409,
      DUPLICATE_TERMINAL_NAME: 409,
      ASSIGN_TERMINAL_LOCKED: 422,
      POSSIBLE_DUPLICATE_EXPENSE: 409,
      PAYROLL_ENTRY_READ_ONLY: 409,
      EXPENSE_ALREADY_PAID: 409,
      FILE_TYPE_NOT_ALLOWED: 415,
      FILE_TOO_LARGE: 413,
      WRONG_PIN: 422,
      DUPLICATE_ADMIN_MOBILE: 409,
      CANNOT_DEACTIVATE_OWNER: 422,
    } as const;
    expect(Object.keys(admin)).toHaveLength(33);
    expect(ERROR_CODES).toMatchObject(admin);
  });
});

describe('MobileNumber', () => {
  it('accepts a 10-digit Indian mobile number', () => {
    expect(MobileNumber.parse('9820012345')).toBe('9820012345');
    expect(MobileNumber.safeParse('6000000000').success).toBe(true);
  });

  it('rejects anything that is not exactly 10 digits starting with 6–9', () => {
    for (const bad of ['5820012345', '982001234', '98200123456', '+919820012345', '98200 12345']) {
      expect(MobileNumber.safeParse(bad).success, bad).toBe(false);
    }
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

describe('event payloads (13 §7)', () => {
  it('settings.updated names the changed settings, never their values', () => {
    const schema = EVENT_PAYLOADS['settings.updated'];
    expect(schema.parse({ fields: ['gstMode', 'gstin'] })).toEqual({
      fields: ['gstMode', 'gstin'],
    });
    expect(schema.safeParse({ fields: ['ownerApprovalPinHash'] }).success).toBe(false);
    // Unknown keys are dropped, so a value can never ride along in a payload.
    expect(schema.parse({ fields: ['upiId'], upiId: 'shop@okaxis' })).toEqual({
      fields: ['upiId'],
    });
  });
});
