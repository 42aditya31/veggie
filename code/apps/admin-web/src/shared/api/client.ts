import * as Sentry from '@sentry/react';
import { type EndpointContract, ErrorEnvelope, INTERNAL_ERROR_MESSAGE } from '@vp/api-core';
import { type z, type ZodType } from 'zod';

import { env } from '@/config/env';

import { ApiError, NETWORK_MESSAGE } from './api-error';

/** The contracts carry the full path; the app swaps their prefix for VITE_API_BASE (03 B.10.1). */
const CONTRACT_PREFIX = '/api/admin/v1';

type SuccessStatus = 200 | 201 | 202 | 204;
type SchemaAt<D extends EndpointContract, S> = S extends keyof D['response']
  ? D['response'][S]
  : never;

/** The parsed body of any 2xx the descriptor declares; `undefined` for 204. */
export type ResponseOf<D extends EndpointContract> = {
  [S in SuccessStatus]: SchemaAt<D, S> extends ZodType ? z.output<SchemaAt<D, S>> : never;
}[SuccessStatus];

/** What a form may send: the body schema's input (before transforms such as mobile normalising). */
export type BodyOf<D extends EndpointContract> = D['request'] extends {
  body: infer B extends ZodType;
}
  ? z.input<B>
  : never;

export type QueryValue = string | number | boolean | readonly string[] | undefined;

export interface RequestOptions<D extends EndpointContract> {
  params?: Record<string, string | number>;
  query?: Record<string, QueryValue>;
  body?: BodyOf<D>;
  idempotencyKey?: string;
  /** The resource `version`, sent as `If-Match: "<version>"`. */
  ifMatch?: number;
  signal?: AbortSignal;
}

export function buildUrl(
  path: string,
  params: RequestOptions<EndpointContract>['params'],
  query: RequestOptions<EndpointContract>['query'],
): URL {
  const filled = path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params?.[name];
    if (value === undefined) throw new Error(`Missing path param "${name}" for ${path}`);
    return encodeURIComponent(String(value));
  });
  const relative = filled.startsWith(CONTRACT_PREFIX)
    ? filled.slice(CONTRACT_PREFIX.length)
    : filled;
  const url = new URL(`${env.VITE_API_BASE}${relative}`, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    const values: readonly (string | number | boolean)[] = Array.isArray(value) ? value : [value];
    for (const v of values) url.searchParams.append(key, String(v));
  }
  return url;
}

/** Seconds from a `Retry-After` header, or null. */
export function retryAfterSeconds(raw: string | null): number | null {
  if (raw === null) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

const retryAfter = (res: Response): number | null =>
  retryAfterSeconds(res.headers.get('Retry-After'));

/** A non-2xx answer as an ApiError (03 B.10.1): the envelope's code and message. */
export function errorFrom(status: number, body: unknown, retry: number | null): ApiError {
  const envelope = ErrorEnvelope.safeParse(body);
  if (!envelope.success) {
    return new ApiError({
      status,
      code: 'INTERNAL',
      message: INTERNAL_ERROR_MESSAGE,
      requestId: null,
    });
  }
  const { code, message, requestId, details } = envelope.data.error;
  return new ApiError({ status, code, message, requestId, details, retryAfterSeconds: retry });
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

const isAbort = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';

/**
 * The only way the app talks to admin-api (03 B.10.1). Cookie session, same origin; X-Request-Id on
 * every call, X-VP-Client on writes (CSRF, 04 E.4); responses parsed with the descriptor's schema.
 */
export async function apiRequest<D extends EndpointContract>(
  descriptor: D,
  opts: RequestOptions<D> = {},
): Promise<ResponseOf<D>> {
  const url = buildUrl(descriptor.path, opts.params, opts.query);
  const requestId = crypto.randomUUID();
  const headers = new Headers({ Accept: 'application/json', 'X-Request-Id': requestId });
  if (descriptor.method !== 'GET') headers.set('X-VP-Client', env.VITE_RELEASE);
  if (opts.idempotencyKey !== undefined) headers.set('Idempotency-Key', opts.idempotencyKey);
  if (opts.ifMatch !== undefined) headers.set('If-Match', `"${opts.ifMatch}"`);
  const hasBody = opts.body !== undefined;
  if (hasBody) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(url, {
      method: descriptor.method,
      credentials: 'same-origin',
      headers,
      body: hasBody ? JSON.stringify(opts.body) : null,
      signal: opts.signal ?? null,
    });
  } catch (error) {
    if (isAbort(error) || opts.signal?.aborted === true) throw error;
    throw new ApiError({ status: 0, code: 'NETWORK', message: NETWORK_MESSAGE, requestId });
  }

  const body = await readJson(res);
  if (!res.ok) throw errorFrom(res.status, body, retryAfter(res));

  const schema: ZodType | undefined = descriptor.response[res.status];
  const parsed = schema?.safeParse(res.status === 204 ? undefined : body);
  if (parsed?.success !== true) {
    const ref = res.headers.get('X-Request-Id') ?? requestId;
    Sentry.captureMessage('API contract mismatch', {
      level: 'error',
      tags: { route: descriptor.path, requestId: ref, status: String(res.status) },
    });
    throw new ApiError({
      status: res.status,
      code: 'CONTRACT_MISMATCH',
      message: INTERNAL_ERROR_MESSAGE,
      requestId: ref,
    });
  }
  // Checked: `parsed.data` passed the descriptor's own schema for this 2xx status.
  return parsed.data as ResponseOf<D>;
}
