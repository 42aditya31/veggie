import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  defineEndpoint,
  ERROR_CODES,
  ErrorEnvelope,
  EVENT_PAYLOADS,
  isErrorCode,
  MobileNumber,
  RESYNC_REQUIRED,
  SseEnvelope,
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
      PRODUCT_HAS_STOCK: 422,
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
    expect(Object.keys(admin)).toHaveLength(34);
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

describe('staff, cashier and terminal event payloads (04 §C.16.3, 13 §7.1)', () => {
  it('accept the documented shapes and nothing else', () => {
    expect(
      EVENT_PAYLOADS['staff.changed'].parse({
        employeeCode: 'EMP-003',
        change: 'employee_created',
      }),
    ).toEqual({ employeeCode: 'EMP-003', change: 'employee_created' });
    expect(EVENT_PAYLOADS['staff.changed'].safeParse({ change: 'salary_raised' }).success).toBe(
      false,
    );
    expect(
      EVENT_PAYLOADS['cashier.updated'].parse({ cashierCode: 'CSH-005', change: 'disabled' }),
    ).toEqual({ cashierCode: 'CSH-005', change: 'disabled' });
    expect(
      EVENT_PAYLOADS['terminal.updated'].parse({
        terminalCode: 'POS-02',
        changes: ['assigned_cashier'],
        assignedCashierCode: null,
        locked: false,
      }).assignedCashierCode,
    ).toBeNull();
    expect(
      EVENT_PAYLOADS['terminal.updated'].safeParse({ terminalCode: 'POS-02', changes: [] }).success,
    ).toBe(false);
  });
});

describe('expense event payload (04 #60–#63, #67)', () => {
  it('names the expense, or null for budgets', () => {
    expect(
      EVENT_PAYLOADS['expense.changed'].parse({ expenseCode: 'EXP-0039', change: 'paid' }),
    ).toEqual({ expenseCode: 'EXP-0039', change: 'paid' });
    expect(
      EVENT_PAYLOADS['expense.changed'].parse({ expenseCode: null, change: 'budgets' }),
    ).toEqual({ expenseCode: null, change: 'budgets' });
    expect(
      EVENT_PAYLOADS['expense.changed'].safeParse({ expenseCode: 'EXP-0039', change: 'x' }).success,
    ).toBe(false);
  });
});

describe('SSE envelope (13 §7)', () => {
  it('carries the sequence, type, time, entity and payload', () => {
    const envelope = {
      seq: 4812,
      type: 'expense.changed',
      at: '2026-12-02T06:00:00.000Z',
      entity: { type: 'expense', id: 'EXP-0039' },
      payload: { expenseCode: 'EXP-0039', change: 'paid' },
    };
    expect(SseEnvelope.parse(envelope)).toEqual(envelope);
    expect(SseEnvelope.safeParse({ ...envelope, at: 'today' }).success).toBe(false);
    expect(RESYNC_REQUIRED).toBe('resync.required');
  });
});

describe('product and stock event payloads (04 §C.16.3, 13 §7.1)', () => {
  it('name products and change kinds only', () => {
    expect(
      EVENT_PAYLOADS['product.updated'].parse({ productIds: [1, 2], fields: ['cost', 'price'] }),
    ).toEqual({ productIds: [1, 2], fields: ['cost', 'price'] });
    expect(
      EVENT_PAYLOADS['product.updated'].safeParse({ productIds: [1], fields: ['cost_paise'] })
        .success,
    ).toBe(false);
    expect(
      EVENT_PAYLOADS['stock.changed'].parse({ productIds: [1], reason: 'sale', ref: 'VP-C-1' }),
    ).toEqual({ productIds: [1], reason: 'sale', ref: 'VP-C-1' });
  });
});

describe('customer event payload (13 §7.1)', () => {
  it('names the customer, the change and the receipt of a payment', () => {
    expect(
      EVENT_PAYLOADS['customer.updated'].parse({
        customerId: 12,
        change: 'udhaar_payment',
        receiptCode: 'VP-P-2627-000001',
      }),
    ).toEqual({ customerId: 12, change: 'udhaar_payment', receiptCode: 'VP-P-2627-000001' });
    expect(
      EVENT_PAYLOADS['customer.updated'].safeParse({ customerId: 12, change: 'paid' }).success,
    ).toBe(false);
  });
});

describe('POS business codes (06 §D.3)', () => {
  it('registers every POS code with its status', () => {
    const pos = {
      TERMINAL_LOCKED: 423,
      TERMINAL_NOT_PAIRED: 403,
      TERMINAL_ASSIGNED_TO_OTHER: 409,
      PAIRING_CODE_INVALID: 422,
      PRICE_CHANGED: 409,
      PRODUCT_UNAVAILABLE: 422,
      PAYMENT_MISMATCH: 422,
      BILL_TOTAL_ZERO: 422,
      IDEMPOTENCY_KEY_REUSED: 409,
      BILL_REVISION_CONFLICT: 409,
      BILL_ALREADY_VOIDED: 409,
      EDIT_NO_CHANGE: 422,
      EDIT_ADDS_ITEM: 422,
      SETTLEMENT_MODE_REQUIRED: 422,
      SETTLEMENT_MODE_NOT_ALLOWED: 422,
      APPROVAL_REQUIRED: 422,
      APPROVAL_PIN_INVALID: 422,
      BILL_HAS_CUSTOMER: 409,
      BUSY_RETRY: 503,
      WRONG_PIN: 422,
      LOCKED: 423,
    } as const;
    expect(ERROR_CODES).toMatchObject(pos);
  });
});

describe('POS event payloads (06 §B.11)', () => {
  it('describe bills by number and amounts in paise', () => {
    const completed = {
      billNo: 'VP-C-2627-000001',
      terminalCode: 'POS-01',
      cashierCode: 'CSH-001',
      totalPaise: 24_800,
      businessDate: '2026-12-04',
      modes: ['cash', 'upi'],
    };
    expect(EVENT_PAYLOADS['bill.completed'].parse(completed)).toEqual(completed);
    expect(
      EVENT_PAYLOADS['bill.edited'].safeParse({ ...completed, status: 'completed' }).success,
    ).toBe(false);
  });

  it('carry the session-ended reason and its message', () => {
    const ended = {
      sessionId: 7,
      terminalCode: 'POS-01',
      reason: 'terminal_locked',
      message: 'Counter locked from the back office',
    };
    expect(EVENT_PAYLOADS['session.ended'].parse(ended)).toEqual(ended);
    expect(EVENT_PAYLOADS['session.ended'].safeParse({ ...ended, reason: 'bored' }).success).toBe(
      false,
    );
  });
});
