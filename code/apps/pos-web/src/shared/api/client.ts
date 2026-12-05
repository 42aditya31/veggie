import * as Sentry from '@sentry/react';
import { type EndpointContract, ErrorEnvelope } from '@vp/api-core';
import { POS_API_PREFIX } from '@vp/pos-contracts';
import { type z, type ZodType } from 'zod';

import { APP_VERSION } from '@/app/version';
import { env } from '@/config/env';

import { ApiError, GENERIC_MESSAGE } from './api-error';
import { routeAuthError } from './auth-router';

/** 304 (catalogue ETag) answers `undefined`: the caller keeps its cached copy. */
type SuccessStatus = 200 | 201 | 204 | 304;
type SchemaAt<D extends EndpointContract, S> = S extends keyof D['response']
  ? D['response'][S]
  : never;

/** The parsed body of any 2xx the descriptor declares; `undefined` for 204. */
export type ResponseOf<D extends EndpointContract> = {
  [S in SuccessStatus]: SchemaAt<D, S> extends ZodType ? z.output<SchemaAt<D, S>> : never;
}[SuccessStatus];

/** What a caller may send: the body schema's input (before transforms). */
export type BodyOf<D extends EndpointContract> = D['request'] extends {
  body: infer B extends ZodType;
}
  ? z.input<B>
  : never;

export type QueryValue = string | number | readonly string[] | undefined;

export interface RequestInput<D extends EndpointContract> {
  params?: Record<string, string | number>;
  query?: Record<string, QueryValue>;
  body?: BodyOf<D>;
  idempotencyKey?: string;
  /** `If-None-Match` for the catalogue (05 §B.6.3). */
  ifNoneMatch?: string;
  /** Sees the raw response, e.g. to read `ETag`. */
  onResponse?: (res: Response) => void;
  signal?: AbortSignal;
  /** Defaults: 8 s for reads, 10 s for commands (05 §B.7.4); callers pass their class's value. */
  timeoutMs?: number;
}

/** The contracts carry the full path; the app swaps their prefix for VITE_API_BASE. */
export function buildUrl(
  path: string,
  params: RequestInput<EndpointContract>['params'],
  query: RequestInput<EndpointContract>['query'],
): URL {
  const filled = path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params?.[name];
    if (value === undefined) throw new Error(`Missing path param "${name}" for ${path}`);
    return encodeURIComponent(String(value));
  });
  const relative = filled.startsWith(POS_API_PREFIX) ? filled.slice(POS_API_PREFIX.length) : filled;
  const url = new URL(`${env.VITE_API_BASE}${relative}`, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    const values: readonly (string | number)[] = Array.isArray(value) ? value : [value];
    for (const v of values) url.searchParams.append(key, String(v));
  }
  return url;
}

/** Headers every POS request carries (05 §B.7.1). */
export function baseHeaders(requestId: string): Headers {
  return new Headers({
    Accept: 'application/json',
    'X-Request-Id': requestId,
    'X-VP-Client': `pos-web@${APP_VERSION}`,
  });
}

/** A non-2xx answer as an ApiError: the envelope's code and message, else the generic copy. */
export function errorFrom(status: number, body: unknown): ApiError {
  const envelope = ErrorEnvelope.safeParse(body);
  if (!envelope.success) {
    return new ApiError({ status, code: 'INTERNAL', message: GENERIC_MESSAGE, requestId: null });
  }
  const { code, message, requestId, details } = envelope.data.error;
  return new ApiError({ status, code, message, requestId, details });
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

const VALIDATE_REQUESTS = import.meta.env.MODE !== 'production';

/**
 * The only way the app talks to pos-api (05 §B.7.1): same-origin cookies, `X-Request-Id` and
 * `X-VP-Client` on every call, the body checked against the contract outside production, the
 * answer parsed with the descriptor's schema. Authentication codes go to the auth router before
 * the error is thrown.
 */
export async function request<D extends EndpointContract>(
  descriptor: D,
  input: RequestInput<D> = {},
): Promise<ResponseOf<D>> {
  const url = buildUrl(descriptor.path, input.params, input.query);
  const requestId = crypto.randomUUID();
  const headers = baseHeaders(requestId);
  if (input.idempotencyKey !== undefined) headers.set('Idempotency-Key', input.idempotencyKey);
  if (input.ifNoneMatch !== undefined) headers.set('If-None-Match', input.ifNoneMatch);
  const hasBody = input.body !== undefined;
  if (hasBody) {
    headers.set('Content-Type', 'application/json');
    if (VALIDATE_REQUESTS) descriptor.request?.body?.parse(input.body);
  }

  const controller = new AbortController();
  // An object, so the timer callback's write is visible to the checks below.
  const state = { timedOut: false };
  const timeoutMs = input.timeoutMs ?? (descriptor.method === 'GET' ? 8_000 : 10_000);
  const timer = setTimeout(() => {
    state.timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => {
    controller.abort();
  };
  if (input.signal?.aborted === true) controller.abort();
  input.signal?.addEventListener('abort', onAbort);

  const fail = (code: 'NETWORK' | 'TIMEOUT' | 'ABORTED') =>
    new ApiError({ status: 0, code, message: GENERIC_MESSAGE, requestId });

  try {
    let res: Response;
    try {
      res = await fetch(url, {
        method: descriptor.method,
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
        body: hasBody ? JSON.stringify(input.body) : null,
        signal: controller.signal,
      });
    } catch {
      if (state.timedOut) throw fail('TIMEOUT');
      if (input.signal?.aborted === true) throw fail('ABORTED');
      throw fail('NETWORK');
    }

    input.onResponse?.(res);
    let body: unknown;
    try {
      body = await readJson(res);
    } catch {
      throw fail(
        state.timedOut ? 'TIMEOUT' : input.signal?.aborted === true ? 'ABORTED' : 'NETWORK',
      );
    }
    if (!res.ok && res.status !== 304) {
      const error = errorFrom(res.status, body);
      routeAuthError(error.code, error.details);
      throw error;
    }

    const schema: ZodType | undefined = descriptor.response[res.status];
    const parsed = schema?.safeParse(res.status === 204 || res.status === 304 ? undefined : body);
    if (parsed?.success !== true) {
      const ref = res.headers.get('X-Request-Id') ?? requestId;
      Sentry.captureMessage('API contract mismatch', {
        level: 'error',
        tags: { route: descriptor.path, request_id: ref, status: String(res.status) },
      });
      throw new ApiError({
        status: res.status,
        code: 'BAD_RESPONSE',
        message: GENERIC_MESSAGE,
        requestId: ref,
      });
    }
    // Checked: `parsed.data` passed the descriptor's own schema for this 2xx status.
    return parsed.data as ResponseOf<D>;
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener('abort', onAbort);
  }
}
