import { BusinessDate, cursorPage, MobileNumber, Paise } from '@vp/api-core';
import { z } from 'zod';

import { BillStatus, SettlementMode } from './bills';
import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';

/**
 * Customers (04 §C.6): the directory, a customer's drawer, ledger and bills (#26–#29), and taking
 * an udhaar (credit) payment (#30). The POS creates customers; the Admin never edits them.
 */

const Count = z.number().int().nonnegative();

export const CustomerTag = z.enum(['counter', 'udhaar', 'weekly', 'online']);
export type CustomerTag = z.infer<typeof CustomerTag>;

/** A customer in the directory. Spend counts every bill, a voided one as 0. */
export const CustomerRow = z.object({
  id: z.number().int(),
  name: z.string(),
  mobile: MobileNumber,
  pincode: z.string(),
  tags: z.array(CustomerTag),
  visits: Count,
  lifetimeSpendPaise: Paise,
  lastSeenAt: z.iso.datetime(),
  udhaarDuePaise: Paise,
  udhaarLimitPaise: Paise.nullable(),
});
export type CustomerRow = z.infer<typeof CustomerRow>;

export const CustomersQuery = z.object({
  /** 3 or more digits search the mobile; anything else the name, any case. */
  q: z.string().trim().max(80).optional(),
  /** `udhaar`: customers tagged "Udhaar" (AB-OQ-8). */
  filter: z.enum(['all', 'udhaar']).default('all'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
  sort: z.enum(['-lastSeenAt', '-udhaarDue', 'name']).default('-lastSeenAt'),
});
export type CustomersQuery = z.infer<typeof CustomersQuery>;

/** #26. The summary covers every customer, whatever the filter. */
export const CustomersResponse = cursorPage(CustomerRow).extend({
  summary: z.object({ allCount: Count, udhaarCount: Count, udhaarOutstandingPaise: Paise }),
});
export type CustomersResponse = z.infer<typeof CustomersResponse>;

/** #27: the drawer header and stats; the Udhaar section shows only when `hasLedger`. */
export const CustomerDetailResponse = CustomerRow.extend({
  stats: z.object({
    lifetimeSpendPaise: Paise,
    udhaarDuePaise: Paise,
    visits: Count,
    /** spend ÷ visits (at least 1), rounded. */
    averageBillPaise: Paise,
  }),
  hasLedger: z.boolean(),
});
export type CustomerDetailResponse = z.infer<typeof CustomerDetailResponse>;

/** #28: oldest first, at most the newest 1 000; balances run over the whole history. */
export const CustomerLedgerResponse = z.object({
  items: z.array(
    z.object({
      id: z.number().int(),
      businessDate: BusinessDate,
      entryType: z.enum(['opening_balance', 'credit_bill', 'bill_edit', 'payment']),
      description: z.string(),
      /** Above 0 adds to the due, below 0 takes off. */
      amountPaise: Paise,
      runningBalancePaise: Paise,
      billNo: z.string().nullable(),
      receiptCode: z.string().nullable(),
    }),
  ),
  limitPaise: Paise.nullable(),
  duePaise: Paise,
});
export type CustomerLedgerResponse = z.infer<typeof CustomerLedgerResponse>;

export const CustomerBillsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
});
export type CustomerBillsQuery = z.infer<typeof CustomerBillsQuery>;

/** #29: the customer's bills, newest first; `modes` are the ways it was paid. */
export const CustomerBillsResponse = cursorPage(
  z.object({
    billNo: z.string(),
    createdAt: z.iso.datetime(),
    totalPaise: Paise,
    status: BillStatus,
    modes: z.array(SettlementMode),
  }),
);
export type CustomerBillsResponse = z.infer<typeof CustomerBillsResponse>;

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

export const listCustomers = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/customers`,
  request: { query: CustomersQuery },
  response: { 200: CustomersResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'customers:view',
});

export const getCustomer = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/customers/{id}`,
  request: { params: CustomerIdParams },
  response: { 200: CustomerDetailResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'customers:view',
});

export const getCustomerLedger = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/customers/{id}/ledger`,
  request: { params: CustomerIdParams },
  response: { 200: CustomerLedgerResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'customers:view',
});

export const listCustomerBills = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/customers/{id}/bills`,
  request: { params: CustomerIdParams, query: CustomerBillsQuery },
  response: { 200: CustomerBillsResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'customers:view',
});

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
