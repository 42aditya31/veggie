import { BusinessDate, Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';
import { ProductUnit } from './products';
import { WastageReason } from './stock';

/**
 * Reports (04 §C.9): daily sales, payment modes and wastage over business dates, both included.
 * Every day of the period is there, with zeros when nothing happened. ‡ fields are left out for
 * the Manager.
 */

const Count = z.number().int().nonnegative();
const Pct = z.number().int();

export const MAX_REPORT_DAYS = 92;
const DAY_MS = 86_400_000;
const daysIn = (from: string, to: string): number =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;

/** `from ≤ to ≤ today` (today is checked by the server); at most 92 days. */
export const ReportQuery = z
  .object({ from: BusinessDate, to: BusinessDate })
  .refine((q) => q.from <= q.to, { path: ['to'], error: 'Refresh and try again.' })
  .refine((q) => q.from > q.to || daysIn(q.from, q.to) <= MAX_REPORT_DAYS, {
    path: ['from'],
    error: 'Pick a shorter period.',
  });
export type ReportQuery = z.infer<typeof ReportQuery>;

/** #39. Sales = billed value by business date, as on the Dashboard. */
export const DailySalesReport = z.object({
  days: z.array(
    z.object({
      date: BusinessDate,
      bills: Count,
      salesPaise: Paise,
      averageBillPaise: Paise.nullable(),
    }),
  ),
  totals: z.object({ bills: Count, salesPaise: Paise, averageBillPaise: Paise.nullable() }),
  /** The day with the most sales (the earliest on a tie); null when nothing was sold. */
  bestDay: z.object({ date: BusinessDate, salesPaise: Paise }).nullable(),
  /** The same number of days just before. */
  previousPeriod: z.object({ salesPaise: Paise, deltaPct: Pct.nullable() }),
});
export type DailySalesReport = z.infer<typeof DailySalesReport>;

/** #40. Shares are of cash + UPI; udhaar is left out of them. */
export const PaymentModesReport = z.object({
  days: z.array(
    z.object({
      date: BusinessDate,
      cashPaise: Paise,
      upiPaise: Paise,
      upiSharePct: Pct.nullable(),
    }),
  ),
  totals: z.object({
    cashPaise: Paise,
    upiPaise: Paise,
    cashSharePct: Pct.nullable(),
    upiSharePct: Pct.nullable(),
    udhaarGivenPaise: Paise,
    /** Bills first paid partly in cash and partly by UPI. */
    splitBills: Count,
  }),
});
export type PaymentModesReport = z.infer<typeof PaymentModesReport>;

/** #41. Costs are ‡ (AB-OQ-12, review F-15: cost ÷ quantity gives the hidden unit cost). */
export const WastageReport = z.object({
  days: z.array(z.object({ date: BusinessDate, costPaise: Paise.optional() })),
  totals: z.object({
    costPaise: Paise.optional(),
    entries: Count,
    /** ‡ cost ÷ sales × 100, one decimal; null when nothing was sold. */
    pctOfSales: z.number().nullable().optional(),
  }),
  /** The product that cost most, and its costliest reason. */
  topItem: z
    .object({
      productId: z.number().int(),
      name: z.string(),
      unit: ProductUnit,
      qtyMilli: Count,
      mainReason: WastageReason,
    })
    .nullable(),
  /** The costliest reason and its share of the cost. */
  topReason: z.object({ reason: WastageReason, sharePct: Pct }).nullable(),
  /** Costliest first. */
  products: z.array(
    z.object({
      productId: z.number().int(),
      name: z.string(),
      unit: ProductUnit,
      qtyMilli: Count,
      mainReason: WastageReason,
      costPaise: Paise.optional(),
    }),
  ),
});
export type WastageReport = z.infer<typeof WastageReport>;

const ERRORS = ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'] as const;

export const getDailySalesReport = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/reports/daily-sales`,
  request: { query: ReportQuery },
  response: { 200: DailySalesReport },
  errors: [...ERRORS],
  auth: 'reports:view',
});

export const getPaymentModesReport = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/reports/payment-modes`,
  request: { query: ReportQuery },
  response: { 200: PaymentModesReport },
  errors: [...ERRORS],
  auth: 'reports:view',
});

export const getWastageReport = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/reports/wastage`,
  request: { query: ReportQuery },
  response: { 200: WastageReport },
  errors: [...ERRORS],
  auth: 'reports:view',
});
