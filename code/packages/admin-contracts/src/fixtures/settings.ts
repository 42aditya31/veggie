import type { ErrorEnvelope } from '@vp/api-core';

import type {
  ChangeOwnerApprovalPinRequest,
  SettingsResponse,
  UpdateSettingsRequest,
} from '../settings';

/** Example data for the settings endpoints (13 §9), with the shop details shown in the design. */

const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

const settings = {
  shopName: 'Veggie Point',
  shopPhone: '+91 98200 12345',
  shopAddress: 'Shop 4, Green Market Road, Andheri West, Mumbai 400053',
  gstMode: 'none',
  gstin: null,
  upiId: 'veggiepoint@okaxis',
  editLimitPaise: 50_000,
  ownerApprovalPinSet: true,
  numberSeries: [
    { key: 'VP-C', fyCode: '2627', nextCode: 'VP-C-2627-000213' },
    { key: 'VP-R', fyCode: '2627', nextCode: 'VP-R-2627-000045' },
    { key: 'VP-P', fyCode: '2627', nextCode: 'VP-P-2627-000019' },
  ],
  version: 1_796_025_600_000,
} satisfies SettingsResponse;

export const settingsFixtures = {
  /** `GET /settings` (both roles). */
  settings,
  /** After "Switch to Regular GST" with a GSTIN. */
  regularGst: {
    ...settings,
    gstMode: 'regular',
    gstin: '27ABCDE1234F1Z5',
    version: 1_796_031_000_000,
  } satisfies SettingsResponse,
  updateRequest: { gstMode: 'regular', gstin: '27ABCDE1234F1Z5' } satisfies UpdateSettingsRequest,
  validationFailed: {
    error: {
      code: 'VALIDATION_FAILED',
      message: 'Enter the shop name.',
      requestId: REQUEST_ID,
      details: { fieldErrors: { shopName: 'Enter the shop name.' } },
    },
  } satisfies ErrorEnvelope,
  ifMatchMissing: {
    error: {
      code: 'VALIDATION_FAILED',
      message: 'Refresh and try again.',
      requestId: REQUEST_ID,
      details: { fieldErrors: { 'headers.if-match': 'Refresh and try again.' } },
    },
  } satisfies ErrorEnvelope,
  preconditionFailed: {
    error: {
      code: 'PRECONDITION_FAILED',
      message: 'Updated elsewhere. Showing the latest.',
      requestId: REQUEST_ID,
      details: { current: settings },
    },
  } satisfies ErrorEnvelope,
  changeApprovalPinRequest: {
    currentPin: '123456',
    newPin: '5678',
  } satisfies ChangeOwnerApprovalPinRequest,
  wrongPin: {
    error: { code: 'WRONG_PIN', message: 'Wrong PIN. Try again.', requestId: REQUEST_ID },
  } satisfies ErrorEnvelope,
  duplicateCashierPin: {
    error: {
      code: 'DUPLICATE_CASHIER_PIN',
      message: 'Pick a different PIN. Another cashier uses it.',
      requestId: REQUEST_ID,
    },
  } satisfies ErrorEnvelope,
};
