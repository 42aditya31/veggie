import type { ErrorEnvelope } from '@vp/api-core';

import type { ReceiveUdhaarRequest, ReceiveUdhaarResponse } from '../customers';

/** Example data for #30 (13 §9): ₹500 of a ₹1,200 due, paid in cash. */
const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

export const customersFixtures = {
  udhaarRequest: { amountPaise: 50_000 } satisfies ReceiveUdhaarRequest,
  udhaarResponse: {
    receipt: {
      code: 'VP-P-2627-000001',
      amountPaise: 50_000,
      businessDate: '2026-12-02',
      mode: 'cash',
    },
    customer: { id: 12, udhaarDuePaise: 70_000 },
  } satisfies ReceiveUdhaarResponse,
  udhaarInvalid422: {
    error: { code: 'UDHAAR_AMOUNT_INVALID', message: 'Enter an amount', requestId: REQUEST_ID },
  } satisfies ErrorEnvelope,
};
