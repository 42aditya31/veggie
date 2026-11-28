import type { EndpointContract } from '@vp/api-core';

/** Prefix of every POS API path (06 §B.2, 13 §3). */
export const POS_API_PREFIX = '/api/pos/v1';

/**
 * Registry of every POS API endpoint descriptor, keyed by operation name. It is empty until the
 * first contract PR (13 §1: contract merged before implementation). Add each endpoint in its
 * module file (src/<module>.ts, 13 §2.1) and list it here. The pos-api contract test checks
 * that every entry is registered as a route.
 */
export const posContracts = {} as const satisfies Record<string, EndpointContract>;
