import type { ErrorEnvelope } from '@vp/api-core';

import type {
  CustomerBillsResponse,
  CustomerDetailResponse,
  CustomerLedgerResponse,
  CustomerRow,
  CustomersResponse,
  ReceiveUdhaarRequest,
  ReceiveUdhaarResponse,
} from '../customers';

/** Meena: 9 visits, ₹1,200 of udhaar due on a ₹2,000 limit (04 #26–#29). */
const meena = {
  id: 12,
  name: 'Meena Joshi',
  mobile: '9820011111',
  pincode: '400703',
  tags: ['counter', 'udhaar'],
  visits: 9,
  lifetimeSpendPaise: 540_000,
  lastSeenAt: '2026-12-02T06:00:00.000Z',
  udhaarDuePaise: 120_000,
  udhaarLimitPaise: 200_000,
} satisfies CustomerRow;

/** Example data for #26–#30 (13 §9); #30: ₹500 of a ₹1,200 due, paid in cash. */
const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

export const customersFixtures = {
  list: {
    items: [
      meena,
      {
        id: 15,
        name: 'Customer',
        mobile: '9876500001',
        pincode: '',
        tags: ['counter'],
        visits: 1,
        lifetimeSpendPaise: 4_000,
        lastSeenAt: '2026-12-01T10:00:00.000Z',
        udhaarDuePaise: 0,
        udhaarLimitPaise: null,
      },
    ],
    nextCursor: null,
    summary: { allCount: 2, udhaarCount: 1, udhaarOutstandingPaise: 120_000 },
  } satisfies CustomersResponse,
  detail: {
    ...meena,
    stats: {
      lifetimeSpendPaise: 540_000,
      udhaarDuePaise: 120_000,
      visits: 9,
      averageBillPaise: 60_000,
    },
    hasLedger: true,
  } satisfies CustomerDetailResponse,
  ledger: {
    items: [
      {
        id: 1,
        businessDate: '2026-11-01',
        entryType: 'opening_balance',
        description: 'Opening balance',
        amountPaise: 170_000,
        runningBalancePaise: 170_000,
        billNo: null,
        receiptCode: null,
      },
      {
        id: 7,
        businessDate: '2026-12-02',
        entryType: 'payment',
        description: 'Payment received VP-P-2627-000001',
        amountPaise: -50_000,
        runningBalancePaise: 120_000,
        billNo: null,
        receiptCode: 'VP-P-2627-000001',
      },
    ],
    limitPaise: 200_000,
    duePaise: 120_000,
  } satisfies CustomerLedgerResponse,
  bills: {
    items: [
      {
        billNo: 'VP-C-2627-000213',
        createdAt: '2026-12-02T06:00:00.000Z',
        totalPaise: 6_050,
        status: 'edited',
        modes: ['cash'],
      },
    ],
    nextCursor: null,
  } satisfies CustomerBillsResponse,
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
