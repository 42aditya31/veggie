import type { EndpointContract } from '@vp/api-core';

/** Prefix of every Admin API path (04 §A, 13 §3). */
export const ADMIN_API_PREFIX = '/api/admin/v1';

/**
 * Registry of every Admin API endpoint descriptor, keyed by operation name. It is empty until the
 * first contract PR (13 §1: contract merged before implementation). Add each endpoint in its
 * module file (src/<module>.ts, 13 §2.1) and list it here. The admin-api contract test checks
 * that every entry is registered as a route.
 */
export const adminContracts = {} as const satisfies Record<string, EndpointContract>;
