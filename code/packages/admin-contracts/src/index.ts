import type { EndpointContract } from '@vp/api-core';

import { login, logout, me } from './auth';
import { changeOwnerApprovalPin, getSettings, updateSettings } from './settings';

export * from './common';
export * from './auth';
export * from './settings';

/**
 * Registry of every Admin API endpoint descriptor, keyed by operation name (13 §1: the contract is
 * merged before the implementation). Each module file (src/<module>.ts, 13 §2.1) defines its
 * endpoints; list them here. The admin-api contract test checks that every entry is registered
 * as a route.
 */
export const adminContracts = {
  login,
  logout,
  me,
  getSettings,
  updateSettings,
  changeOwnerApprovalPin,
} as const satisfies Record<string, EndpointContract>;
