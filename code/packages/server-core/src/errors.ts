import { ERROR_CODES, type ErrorCode } from '@vp/api-core';

export interface AppErrorOptions {
  code: string;
  statusCode: number;
  /** Safe to show to the user: the exact UI copy from the product docs (02 §8.2). */
  message: string;
  details?: Record<string, unknown>;
  cause?: unknown;
}

/**
 * Base class for every expected error a backend throws. The error handler turns it into the
 * envelope. Apps add subclasses (e.g. ConflictError) and business codes from @vp/api-core.
 */
export class AppError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details: Record<string, unknown> | undefined;

  constructor({ code, statusCode, message, details, cause }: AppErrorOptions) {
    super(message, { cause });
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

/** Builds an AppError for a registered code, taking its HTTP status from the registry. */
export const appError = (
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): AppError =>
  new AppError({ code, statusCode: ERROR_CODES[code], message, ...(details ? { details } : {}) });
