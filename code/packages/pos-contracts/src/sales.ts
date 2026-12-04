import { z } from 'zod';

import { BillDetail } from './bills';
import {
  BillNo,
  CustomerMobile,
  definePosEndpoint,
  EntryMode,
  freeText,
  Paise,
  POS_API_PREFIX,
  QtyMilli,
} from './common';

/** Complete a sale #11 and look one up by `txn` #19 (06 §C.7, §D.2). */

/** `{terminal}-{base36 time}-{random4}`, e.g. `POS-01-mf3k2a-x7q2` ([Confirmed]). */
export const Txn = z.string().regex(/^POS-\d{2}-[0-9a-z]{6,12}-[0-9a-z]{4}$/);

export const SaleLine = z
  .object({
    productId: z.number().int().positive(),
    qtyMilli: QtyMilli,
    /** The price when the line was added; checked against the 30-minute window (F5). */
    unitPricePaise: Paise.refine((p) => p > 0),
    entryMode: EntryMode,
  })
  .strict();

/** Cash (with what the customer handed over), UPI, or a split of the two (no credit, OD-07). */
export const SalePayment = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('cash'), cashTenderedPaise: Paise }).strict(),
  z.object({ mode: z.literal('upi') }).strict(),
  z.object({ mode: z.literal('split'), cashPaise: Paise }).strict(),
]);
export type SalePayment = z.infer<typeof SalePayment>;

export const CreateSaleRequest = z
  .object({
    txn: Txn,
    lines: z.array(SaleLine).min(1).max(100),
    payment: SalePayment,
    /** The TOTAL the customer was shown; the server's own total must match it. */
    expectedTotalPaise: Paise,
    customer: z
      .object({
        mobile: CustomerMobile,
        name: freeText(1, 80, 'Enter a name of up to 80 characters.').optional(),
      })
      .strict(),
    delivery: z.literal('print'),
  })
  .strict();
export type CreateSaleRequest = z.infer<typeof CreateSaleRequest>;

export const SaleResponse = BillDetail.extend({
  /** True when this `txn` was already saved: the original bill, never a second one. */
  replayed: z.boolean(),
  nextBillNoPreview: BillNo,
});
export type SaleResponse = z.infer<typeof SaleResponse>;

export const SaleTxnParams = z.object({ txn: Txn }).strict();

const SESSION_ERRORS = ['UNAUTHENTICATED', 'SESSION_ENDED', 'DEVICE_NOT_PAIRED'] as const;

export const createSale = definePosEndpoint({
  method: 'POST',
  path: `${POS_API_PREFIX}/sales`,
  request: { body: CreateSaleRequest },
  response: { 201: SaleResponse, 200: SaleResponse },
  errors: [
    'VALIDATION_FAILED',
    ...SESSION_ERRORS,
    'PRICE_CHANGED',
    'IDEMPOTENCY_KEY_REUSED',
    'PRODUCT_UNAVAILABLE',
    'PAYMENT_MISMATCH',
    'BILL_TOTAL_ZERO',
    'BUSY_RETRY',
  ],
  auth: 'session',
  idempotency: 'txn',
});

export const getSaleByTxn = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/sales/{txn}`,
  request: { params: SaleTxnParams },
  response: { 200: BillDetail },
  errors: ['VALIDATION_FAILED', 'NOT_FOUND', ...SESSION_ERRORS],
  auth: 'session',
});
