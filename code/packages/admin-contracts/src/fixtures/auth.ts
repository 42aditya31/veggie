import type { ErrorEnvelope } from '@vp/api-core';
import type { z } from 'zod';

import type { LoginRequest, MeResponse, OwnerRecoveryRefusal, OwnerRecoveryRequest } from '../auth';
import { type Permission, PERMISSIONS } from '../common';

/** Example data for the auth endpoints (13 §9): one example per status, owner and manager. */

const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

/** The Manager's keys as enforced by the server (02 §7.1); the owner holds every key. */
const MANAGER_PERMISSIONS: Permission[] = [
  'dashboard:view',
  'prices:enter_daily_cost',
  'prices:toggle_availability',
  'products:edit_details',
  'stock:adjust',
  'customers:view',
  'customers:receive_payment',
  'invoices:view',
  'invoices:reprint',
  'day_close:approve',
  'reports:view',
  'employees:view',
  'advances:pay',
  'expenses:view',
  'expenses:write',
  'expenses:export',
  'pos_admin:manage',
];

const session = { expiresAt: '2026-12-07T08:00:00.000Z', idleTimeoutSeconds: 43_200 };

export const authFixtures = {
  /** As typed on the sign-in card; the schema keeps the last 10 digits. */
  loginRequest: { mobile: '+91 98200 12345', pin: '123456' } satisfies z.input<typeof LoginRequest>,

  ownerMe: {
    user: { id: 1, name: 'Anil Shah', role: 'owner', mobile: '9820012345' },
    permissions: [...PERMISSIONS],
    session,
  } satisfies MeResponse,

  managerMe: {
    user: { id: 2, name: 'Sunita Rao', role: 'manager', mobile: '9820022331' },
    permissions: MANAGER_PERMISSIONS,
    session,
  } satisfies MeResponse,

  /** 400: the first failing field's message, every field in `fieldErrors` (04 §B.5). */
  validationFailed: {
    error: {
      code: 'VALIDATION_FAILED',
      message: 'Enter a 10-digit mobile number.',
      requestId: REQUEST_ID,
      details: {
        fieldErrors: { mobile: 'Enter a 10-digit mobile number.', pin: 'Enter your 6-digit PIN.' },
      },
    },
  } satisfies ErrorEnvelope,

  /** 401: unknown mobile, inactive user and wrong PIN look the same (04 §C.1 #1). */
  invalidCredentials: {
    error: {
      code: 'INVALID_CREDENTIALS',
      message: 'Wrong mobile number or PIN. Try again.',
      requestId: REQUEST_ID,
    },
  } satisfies ErrorEnvelope,

  /** 423: five wrong PINs within 15 minutes lock sign-in for 15 minutes (04 §E.3). */
  locked: {
    error: {
      code: 'LOCKED',
      message: 'Too many tries. Wait 15 minutes and try again.',
      requestId: REQUEST_ID,
      details: { until: '2026-11-30T08:15:00.000Z' },
    },
  } satisfies ErrorEnvelope,

  /** Owner PIN reset with the setup key (spec 17 §2). The key here is a made-up example. */
  ownerRecoveryRequest: {
    newPin: '482913',
    confirmPin: '482913',
    setupKey: 'vpsk_EXAMPLE0000000000000000000000000000000000',
  } satisfies z.input<typeof OwnerRecoveryRequest>,

  /** 400: a wrong key is reported on its field, like any other wrong value. */
  ownerRecoveryWrongKey: {
    error: {
      code: 'VALIDATION_FAILED',
      message: 'Wrong setup key. Check it and try again.',
      requestId: REQUEST_ID,
      details: { fieldErrors: { setupKey: 'Wrong setup key. Check it and try again.' } },
    },
  } satisfies ErrorEnvelope,

  /** 403: each key works once; the next reset needs a new key from the server. */
  ownerRecoveryKeyUsed: {
    error: {
      code: 'FORBIDDEN',
      message: 'This setup key was already used. Make a new one on the server.',
      requestId: REQUEST_ID,
      details: { reason: 'key_used' } satisfies OwnerRecoveryRefusal,
    },
  } satisfies ErrorEnvelope,
};
