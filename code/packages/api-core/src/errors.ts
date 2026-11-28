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
