import { INTERNAL_ERROR_MESSAGE } from '@vp/api-core';

/** Codes the client raises itself, next to the server's `ERROR_CODES` (03 B.10.1). */
export type ClientErrorCode = 'NETWORK' | 'INTERNAL' | 'CONTRACT_MISMATCH';

export const NETWORK_MESSAGE = 'No connection. Check the internet and try again.';
export { INTERNAL_ERROR_MESSAGE };

export interface ApiErrorInit {
  status: number;
  code: string;
  message: string;
  requestId: string | null;
  details?: Record<string, unknown> | undefined;
  retryAfterSeconds?: number | null;
}

/** Every failed API call surfaces as this; screens branch on `code`, never on `message`. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly details: Record<string, unknown> | undefined;
  /** From `Retry-After` on 429/503; null when absent. */
  readonly retryAfterSeconds: number | null;

  constructor(init: ApiErrorInit) {
    super(init.message);
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.details = init.details;
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }
}

export const isApiError = (value: unknown): value is ApiError => value instanceof ApiError;
