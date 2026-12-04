import { z } from 'zod';

/**
 * Generic error codes shared by both APIs, with their HTTP status (13 §5.1).
 * Business codes (e.g. BILL_REVISION_CONFLICT) are added here by the owning backend team in a
 * PR to this file, as 13 §5 requires. Frontends branch on `code`, never on `message`.
 */
export const ERROR_CODES = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  SESSION_ENDED: 401,
  DEVICE_NOT_PAIRED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  PRECONDITION_FAILED: 412,
  LOCKED: 423,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  BUSY_RETRY: 503,

  // Admin business codes (04 §C.0.3). WRONG_PIN is shared with the POS (13 §5.2).
  INVALID_CREDENTIALS: 401,
  IDEMPOTENCY_KEY_REUSED: 409,
  PRICE_ABOVE_MRP: 422,
  MRP_BELOW_PRICE: 422,
  PRODUCT_TRACKED: 422,
  PRODUCT_NOT_TRACKED: 422,
  /** A counted product's unit changes only at zero stock (review PR #1, F-21). */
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

  // POS business codes (06 §D.3). WRONG_PIN, LOCKED, IDEMPOTENCY_KEY_REUSED and BUSY_RETRY above.
  TERMINAL_LOCKED: 423,
  TERMINAL_NOT_PAIRED: 403,
  TERMINAL_ASSIGNED_TO_OTHER: 409,
  PAIRING_CODE_INVALID: 422,
  PRICE_CHANGED: 409,
  PRODUCT_UNAVAILABLE: 422,
  PAYMENT_MISMATCH: 422,
  BILL_TOTAL_ZERO: 422,
  BILL_REVISION_CONFLICT: 409,
  BILL_ALREADY_VOIDED: 409,
  EDIT_NO_CHANGE: 422,
  EDIT_ADDS_ITEM: 422,
  SETTLEMENT_MODE_REQUIRED: 422,
  SETTLEMENT_MODE_NOT_ALLOWED: 422,
  APPROVAL_REQUIRED: 422,
  APPROVAL_PIN_INVALID: 422,
  BILL_HAS_CUSTOMER: 409,
} as const satisfies Record<string, number>;

export type ErrorCode = keyof typeof ERROR_CODES;

export const isErrorCode = (value: string): value is ErrorCode => Object.hasOwn(ERROR_CODES, value);

/** Message for every 5xx response (02 §8.2): never a stack trace, SQL or internal id. */
export const INTERNAL_ERROR_MESSAGE = 'Something went wrong. Try again.';

/**
 * Body of every non-2xx response from either backend (02 §8.2).
 * `code` is validated by format, not against the registry, so an older frontend still parses
 * an envelope carrying a code added after it was built (13 §10 compatibility rule).
 */
export const ErrorEnvelope = z.object({
  error: z.object({
    code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    message: z.string(),
    requestId: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

export type ErrorEnvelope = z.infer<typeof ErrorEnvelope>;
