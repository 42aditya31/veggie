import type {
  AttentionResponse,
  DashboardSummaryResponse,
  MoneyFlowResponse,
  SalesByHourResponse,
  TopProductsResponse,
} from '../dashboard';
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
/** The owner's "Today" (#4): ₹12,400 of sales against ₹3,000 paid out. */
const summaryOwner = {
  range: 'today',
  from: '2026-12-02',
  to: '2026-12-02',
  businessDate: '2026-12-02',
  sales: { valuePaise: 1_240_000, bills: 62, deltaPct: 5, compare: 'yesterday' },
  expensesPaid: {
    valuePaise: 300_000,
    payments: 3,
    deltaPct: null,
    compareFrom: '2026-12-01',
    compareTo: '2026-12-01',
  },
  netCashPaise: 940_000,
  udhaarReceivedPaise: 50_000,
  estGrossProfit: { valuePaise: 396_800, gpPct: 32 },
  strip: {
    averageBillPaise: 20_000,
    udhaarOutstandingPaise: 120_000,
    billsToPayPaise: 980_000,
    salaryStillToPayPaise: 400_000,
    staffAdvancesPaise: 150_000,
    stockValueAtCostPaise: 2_250_000,
    wastageTodayPaise: 6_000,
    customersWithUdhaar: 4,
  },
  quickActions: { costsUpdatedToday: 38, productsTotal: 42, lowStockCount: 2 },
  paymentSplit: {
    cashPaise: 700_000,
    upiPaise: 540_000,
    udhaarPaise: 0,
    collectedPaise: 1_240_000,
  },
  expensesByCategory: [
    { categoryId: 3, name: 'Tea & snacks', color: '#B45309', paidPaise: 200_000, sharePct: 67 },
    { categoryId: 5, name: 'Transport', color: '#0369A1', paidPaise: 100_000, sharePct: 33 },
  ],
} satisfies DashboardSummaryResponse;

const {
  estGrossProfit: _gp,
  strip: {
    salaryStillToPayPaise: _salary,
    stockValueAtCostPaise: _stock,
    wastageTodayPaise: _waste,
    ...strip
  },
  ...summaryRest
} = summaryOwner;

export const dashboardFixtures = {
  summaryOwner,
  /** The same day for the Manager: the ‡ fields are not there. */
  summaryManager: { ...summaryRest, strip } satisfies DashboardSummaryResponse,
  topProducts: {
    items: [
      { rank: 1, productId: 3, name: 'Tomato', unit: 'kg', qtyMilli: 32_500, amountPaise: 130_000 },
      { rank: 2, productId: 7, name: 'Onion', unit: 'kg', qtyMilli: 30_000, amountPaise: 90_000 },
    ],
  } satisfies TopProductsResponse,
  salesByHour: {
    slots: Array.from({ length: 14 }, (_, i) => ({
      hour: i + 7,
      salesPaise: i === 4 ? 210_000 : 80_000,
    })),
  } satisfies SalesByHourResponse,
  moneyFlow: {
    days: [
      { date: '2026-11-26', salesPaise: 1_100_000, expensesPaidPaise: 0, inRange: false },
      { date: '2026-12-02', salesPaise: 1_240_000, expensesPaidPaise: 300_000, inRange: true },
    ],
    totals: { moneyInPaise: 2_340_000, moneyOutPaise: 300_000, leftOverPaise: 2_040_000 },
  } satisfies MoneyFlowResponse,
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
