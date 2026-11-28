import type { ZodType } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * Shape of one endpoint descriptor in a contract package (13 §2.2). Each backend spec defines
 * its own `auth` values (e.g. 'session', 'device'), so `auth` is a plain string here.
 */
export interface EndpointContract {
  readonly method: HttpMethod;
  /** Full path including the API prefix, with `{param}` placeholders, e.g. `/api/pos/v1/bills/{billNo}`. */
  readonly path: string;
  readonly request?: {
    readonly params?: ZodType;
    readonly query?: ZodType;
    readonly body?: ZodType;
    readonly headers?: ZodType;
  };
  readonly response: Readonly<Partial<Record<number, ZodType>>>;
  readonly errors: readonly string[];
  readonly auth: string;
  readonly idempotency?: 'txn' | 'header';
}

/** Identity helper that type-checks a descriptor while keeping its literal types. */
export const defineEndpoint = <const T extends EndpointContract>(contract: T): T => contract;

/** Converts a contract path (`/bills/{billNo}`) to Fastify's route syntax (`/bills/:billNo`). */
export const toFastifyPath = (path: string): string => path.replace(/\{([A-Za-z0-9_]+)\}/g, ':$1');
