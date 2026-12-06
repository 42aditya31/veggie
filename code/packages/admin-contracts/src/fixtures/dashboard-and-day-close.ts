import type { AttentionResponse } from '../dashboard';
import type {
  ApproveDayCloseRequest,
  ApproveDayCloseResponse,
  DayClose,
  DayCloseResponse,
  PaymentsSummaryResponse,
  ReopenDayCloseResponse,
  UpiReceiptsResponse,
} from '../day-close';

/** Example data for #5 and #34–#38 (13 §9). */
export const dashboardFixtures = {
  attentionResponse: {
    items: [
      { kind: 'costs_not_entered', count: 4 },
      {
        kind: 'bills_due_this_week',
        count: 1,
        amountPaise: 980_000,
        payees: ['Shree Dairy · 15-day credit'],
      },
      { kind: 'salary_still_to_pay', amountPaise: 400_000, dueOn: '2027-01-05' },
      { kind: 'stock_mismatches', count: 1, productNames: ['Chilli'] },
      {
        kind: 'running_low',
        count: 1,
        items: [{ productId: 3, name: 'Ginger', unit: 'kg', onHandMilli: 2_000 }],
      },
      { kind: 'day_not_closed', businessDate: '2026-12-02' },
    ],
  } satisfies AttentionResponse,
};

/** 2 December: ₹2,000 float + ₹8,450 cash in − ₹40 refund + ₹500 udhaar; ₹20 short. */
const closed = {
  openingFloatPaise: 200_000,
  expectedCashPaise: 1_091_000,
  countedCashPaise: 1_089_000,
  denominations: {
    '500': 15,
    '200': 10,
    '100': 10,
    '50': 7,
    '20': 1,
    '10': 2,
    '5': 0,
    '2': 0,
    '1': 0,
  },
  differencePaise: -2_000,
  differenceReason: 'wrong_change',
  upiTotalPaise: 312_000,
  approvedBy: { id: 2, name: 'Ramesh Patel' },
  approvedAt: '2026-12-02T15:30:00.000Z',
  reopenedBy: null,
  reopenedAt: null,
  reopenReason: null,
} satisfies DayClose;

const expected = {
  cashSalesPaise: 840_000,
  cashCollectsPaise: 5_000,
  cashRefundsPaise: 4_000,
  udhaarCashReceiptsPaise: 50_000,
  expectedExcludingFloatPaise: 891_000,
};

export const dayCloseFixtures = {
  paymentsSummary: {
    businessDate: '2026-12-02',
    cashPaise: 891_000,
    upiPaise: 312_000,
    totalCollectedPaise: 1_203_000,
    udhaarGivenPaise: 0,
    udhaarCashReceivedPaise: 50_000,
    upiId: 'veggiepoint@okaxis',
  } satisfies PaymentsSummaryResponse,
  upiReceipts: {
    items: [
      {
        billNo: 'VP-C-2627-000231',
        at: '2026-12-02T12:10:00.000Z',
        amountPaise: 12_000,
        direction: 'sale',
      },
      {
        billNo: 'VP-C-2627-000213',
        at: '2026-12-02T08:00:00.000Z',
        amountPaise: 2_000,
        direction: 'collect',
      },
    ],
    summary: { count: 2, totalPaise: 14_000 },
  } satisfies UpiReceiptsResponse,
  openDay: {
    businessDate: '2026-12-02',
    status: 'open',
    expected,
    suggestedOpeningFloatPaise: 200_000,
    close: null,
    version: null,
  } satisfies DayCloseResponse,
  closedDay: {
    businessDate: '2026-12-02',
    status: 'closed',
    expected,
    suggestedOpeningFloatPaise: 200_000,
    close: closed,
    version: 1_764_689_400_000,
  } satisfies DayCloseResponse,
  approveRequest: {
    businessDate: '2026-12-02',
    openingFloatPaise: 200_000,
    denominations: closed.denominations,
    differenceReason: 'wrong_change',
  } satisfies ApproveDayCloseRequest,
  approveResponse: { ...closed, status: 'closed' } satisfies ApproveDayCloseResponse,
  /** 422: counted differs and no reason was picked. */
  reasonRequired: {
    error: {
      code: 'DAY_CLOSE_REASON_REQUIRED',
      message: 'Reason for the difference (required)',
      requestId: 'req-1',
    },
  },
  reopenResponse: {
    businessDate: '2026-12-01',
    status: 'reopened',
    reopenedBy: { id: 1, name: 'Anil Shah' },
    reopenedAt: '2026-12-02T06:00:00.000Z',
  } satisfies ReopenDayCloseResponse,
};
