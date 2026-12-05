import { INTERNAL_ERROR_MESSAGE } from '@vp/api-core';

/** Codes the client raises itself, next to the server's `ERROR_CODES` (05 §B.7.2). */
export type ClientErrorCode = 'NETWORK' | 'TIMEOUT' | 'ABORTED' | 'BAD_RESPONSE';

/** One sentence for any failure the server did not word (05 §B.7.2, 02 §8.2). */
export const GENERIC_MESSAGE = INTERNAL_ERROR_MESSAGE;

export interface ApiErrorInit {
  status: number;
  code: string;
  message: string;
  requestId: string | null;
  details?: unknown;
}

/** Every failed API call surfaces as this; screens branch on `code`, never on `message`. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  /** 0 for client-side codes. */
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  /** Narrowed per code by whoever reads it. */
  readonly details: unknown;

  constructor(init: ApiErrorInit) {
    super(init.message);
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.details = init.details;
  }
}

export const isApiError = (value: unknown): value is ApiError => value instanceof ApiError;

/** No HTTP answer arrived: the request may or may not have reached the server. */
export const isNoAnswer = (value: unknown): boolean =>
  isApiError(value) && (value.code === 'NETWORK' || value.code === 'TIMEOUT');
