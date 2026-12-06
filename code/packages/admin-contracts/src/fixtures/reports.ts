import type { DailySalesReport, PaymentModesReport, WastageReport } from '../reports';

/** Example data for #39–#41 (13 §9): 30 Nov … 2 Dec. */
const wastageOwner = {
  days: [
    { date: '2026-11-30', costPaise: 0 },
    { date: '2026-12-01', costPaise: 4_500 },
    { date: '2026-12-02', costPaise: 6_000 },
  ],
  totals: { costPaise: 10_500, entries: 3, pctOfSales: 0.3 },
  topItem: { productId: 3, name: 'Tomato', unit: 'kg', qtyMilli: 3_000, mainReason: 'spoiled' },
  topReason: { reason: 'spoiled', sharePct: 86 },
  products: [
    {
      productId: 3,
      name: 'Tomato',
      unit: 'kg',
      qtyMilli: 3_000,
      mainReason: 'spoiled',
      costPaise: 9_000,
    },
    {
      productId: 9,
      name: 'Coriander',
      unit: 'bunch',
      qtyMilli: 3_000,
      mainReason: 'damaged',
      costPaise: 1_500,
    },
  ],
} satisfies WastageReport;

export const reportsFixtures = {
  query: { from: '2026-11-30', to: '2026-12-02' },
  dailySales: {
    days: [
      { date: '2026-11-30', bills: 0, salesPaise: 0, averageBillPaise: null },
      { date: '2026-12-01', bills: 55, salesPaise: 1_100_000, averageBillPaise: 20_000 },
      { date: '2026-12-02', bills: 62, salesPaise: 1_240_000, averageBillPaise: 20_000 },
    ],
    totals: { bills: 117, salesPaise: 2_340_000, averageBillPaise: 20_000 },
    bestDay: { date: '2026-12-02', salesPaise: 1_240_000 },
    previousPeriod: { salesPaise: 2_200_000, deltaPct: 6 },
  } satisfies DailySalesReport,
  paymentModes: {
    days: [
      { date: '2026-11-30', cashPaise: 0, upiPaise: 0, upiSharePct: null },
      { date: '2026-12-01', cashPaise: 600_000, upiPaise: 500_000, upiSharePct: 45 },
      { date: '2026-12-02', cashPaise: 700_000, upiPaise: 540_000, upiSharePct: 44 },
    ],
    totals: {
      cashPaise: 1_300_000,
      upiPaise: 1_040_000,
      cashSharePct: 56,
      upiSharePct: 44,
      udhaarGivenPaise: 0,
      splitBills: 4,
    },
  } satisfies PaymentModesReport,
  wastageOwner,
  /** The same period for the Manager: no costs (AB-OQ-12). */
  wastageManager: {
    days: wastageOwner.days.map(({ date }) => ({ date })),
    totals: { entries: 3 },
    topItem: wastageOwner.topItem,
    topReason: wastageOwner.topReason,
    products: wastageOwner.products.map(({ costPaise: _cost, ...product }) => product),
  } satisfies WastageReport,
};
