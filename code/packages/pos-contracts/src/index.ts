import type { EndpointContract } from '@vp/api-core';

import { getBill, listBills, reprintBill, setBillCustomer } from './bills';
import { getCatalog } from './catalog';
import { lookupCustomers } from './customers';
import { getDevice, heartbeat, pairDevice } from './device';
import { createBillEdit } from './edits';
import { eventStream, getMeta } from './meta';
import { createSale, getSaleByTxn } from './sales';
import { getSession, getSessionOptions, getSessionSummary, signIn, signOut } from './session';

export * from './bills';
export * from './catalog';
export * from './common';
export * from './customers';
export * from './device';
export * from './edits';
export * from './meta';
export * from './sales';
export * from './session';

/**
 * Registry of every POS API endpoint descriptor (06 §D.1), keyed by operation name. The pos-api
 * contract test checks that every entry is registered as a route with its auth level.
 */
export const posContracts = {
  pairDevice,
  getDevice,
  heartbeat,
  getSessionOptions,
  signIn,
  getSession,
  getSessionSummary,
  signOut,
  getCatalog,
  lookupCustomers,
  createSale,
  listBills,
  getBill,
  setBillCustomer,
  reprintBill,
  createBillEdit,
  eventStream,
  getMeta,
  getSaleByTxn,
} as const satisfies Record<string, EndpointContract>;
