import { Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';

/**
 * Customers (04 §C.6). So far #30: taking an udhaar (credit) payment. The list, ledger and bills
 * read the POS bills and come with them.
 */

export const CustomerIdParams = z.object({ id: z.coerce.number().int().positive() });

const AMOUNT_MESSAGE = 'Enter an amount';

/** "Confirm payment" (#30). An amount above the due is silently capped to the due [Confirmed]. */
export const ReceiveUdhaarRequest = z.object({
  amountPaise: z.number({ error: AMOUNT_MESSAGE }).int(AMOUNT_MESSAGE).positive(AMOUNT_MESSAGE),
});
export type ReceiveUdhaarRequest = z.infer<typeof ReceiveUdhaarRequest>;

export const ReceiveUdhaarResponse = z.object({
  receipt: z.object({
    code: z.string(),
    amountPaise: Paise,
    businessDate: z.iso.date(),
    mode: z.literal('cash'),
  }),
  customer: z.object({ id: z.number().int(), udhaarDuePaise: Paise }),
});
export type ReceiveUdhaarResponse = z.infer<typeof ReceiveUdhaarResponse>;

export const receiveUdhaarPayment = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/customers/{id}/udhaar-receipts`,
  request: { params: CustomerIdParams, body: ReceiveUdhaarRequest },
  response: { 201: ReceiveUdhaarResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'UDHAAR_AMOUNT_INVALID',
    'IDEMPOTENCY_KEY_REUSED',
  ],
  auth: 'customers:receive_payment',
  idempotency: 'header',
});
