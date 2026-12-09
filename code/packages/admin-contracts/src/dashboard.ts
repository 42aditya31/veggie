import { BusinessDate, Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';
import { ProductUnit } from './products';

/**
 * Dashboard (04 §C.2): the figures of a range (#4), what needs attention (#5), and a day's top
 * products, sales by hour and money flow (#6–#8). Every figure comes from stored rows by business
 * date. ‡ fields are left out for the Manager.
 */

const Count = z.number().int();
const NonNegative = z.number().int().nonnegative();

/** today; today−6 … today; the 1st … today. */
export const DashboardRange = z.enum(['today', 'last_7_days', 'this_month']);
export type DashboardRange = z.infer<typeof DashboardRange>;

export const DashboardRangeQuery = z.object({ range: DashboardRange.default('today') });
export type DashboardRangeQuery = z.infer<typeof DashboardRangeQuery>;

/** A business date, today when left out. */
export const DashboardDateQuery = z.object({ date: BusinessDate.optional() });
export type DashboardDateQuery = z.infer<typeof DashboardDateQuery>;

/** `round((current − previous) / previous × 100)`; null when previous is 0. */
const DeltaPct = z.number().int().nullable();

/** #4 */
export const DashboardSummaryResponse = z.object({
  range: DashboardRange,
  from: BusinessDate,
  to: BusinessDate,
  businessDate: BusinessDate,
  /** Billed value of the range's bills (voided ones 0); "This month" has no comparison. */
  sales: z.object({
    valuePaise: Paise,
    bills: NonNegative,
    deltaPct: DeltaPct,
    compare: z.enum(['yesterday', 'last_week']).nullable(),
  }),
  /** Paid expenses and payroll payments (recoveries left out), by the day they were paid. */
  expensesPaid: z.object({
    valuePaise: Paise,
    payments: NonNegative,
    deltaPct: DeltaPct,
    compareFrom: BusinessDate,
    compareTo: BusinessDate,
  }),
  /** sales − expenses paid; may be below 0. */
  netCashPaise: Paise,
  udhaarReceivedPaise: Paise,
  /** ‡ From the catalogue's prices and costs; `gpPct` a whole percent. */
  estGrossProfit: z.object({ valuePaise: Paise, gpPct: z.number().int() }).optional(),
  strip: z.object({
    averageBillPaise: Paise.nullable(),
    udhaarOutstandingPaise: Paise,
    billsToPayPaise: Paise,
    salaryStillToPayPaise: Paise.optional(), // ‡
    staffAdvancesPaise: Paise,
    stockValueAtCostPaise: Paise.optional(), // ‡
    /** ‡ (review F-15, AB-OQ-12: wastage at cost is the owner's). */
    wastageTodayPaise: Paise.optional(),
    customersWithUdhaar: NonNegative,
  }),
  quickActions: z.object({
    costsUpdatedToday: NonNegative,
    productsTotal: NonNegative,
    lowStockCount: NonNegative,
  }),
  /** Collected includes udhaar given; udhaar received is not in it. */
  paymentSplit: z.object({
    cashPaise: Paise,
    upiPaise: Paise,
    udhaarPaise: Paise,
    collectedPaise: Paise,
  }),
  /** The top 6 categories by paid amount; empty when nothing was paid. */
  expensesByCategory: z.array(
    z.object({
      categoryId: z.number().int(),
      name: z.string(),
      color: z.string(),
      paidPaise: Paise,
      sharePct: z.number().int(),
    }),
  ),
});
export type DashboardSummaryResponse = z.infer<typeof DashboardSummaryResponse>;

/** #6: the day's top 5 products by current line amount of bills not voided. */
export const TopProductsResponse = z.object({
  items: z.array(
    z.object({
      rank: z.number().int().min(1).max(5),
      productId: z.number().int(),
      name: z.string(),
      unit: ProductUnit,
      qtyMilli: NonNegative,
      amountPaise: Paise,
    }),
  ),
});
export type TopProductsResponse = z.infer<typeof TopProductsResponse>;

/** #7: 14 slots, 7 AM … 8 PM (IST); earlier bills count at 7, later ones at 20. */
export const SalesByHourResponse = z.object({
  slots: z.array(z.object({ hour: z.number().int().min(7).max(20), salesPaise: Paise })),
});
export type SalesByHourResponse = z.infer<typeof SalesByHourResponse>;

/** #8: one bar per day of the window; totals cover the whole window. */
export const MoneyFlowResponse = z.object({
  days: z.array(
    z.object({
      date: BusinessDate,
      salesPaise: Paise,
      expensesPaidPaise: Paise,
      /** The day is in the chosen range (the window can be longer). */
      inRange: z.boolean(),
    }),
  ),
  totals: z.object({ moneyInPaise: Paise, moneyOutPaise: Paise, leftOverPaise: Paise }),
});
export type MoneyFlowResponse = z.infer<typeof MoneyFlowResponse>;

/** The design's order; each row appears only when its condition holds [Confirmed]. */
export const AttentionItem = z.discriminatedUnion('kind', [
  /** Products whose cost was not entered today. */
  z.object({ kind: z.literal('costs_not_entered'), count: Count }),
  /** Unpaid bills due by Sunday, overdue ones included. */
  z.object({
    kind: z.literal('bills_due_this_week'),
    count: Count,
    amountPaise: Paise,
    payees: z.array(z.string()),
  }),
  /** Salary left to pay this month; the owner only. */
  z.object({ kind: z.literal('salary_still_to_pay'), amountPaise: Paise, dueOn: BusinessDate }),
  /** Products the counter sold past their stock. */
  z.object({
    kind: z.literal('stock_mismatches'),
    count: Count,
    productNames: z.array(z.string()),
  }),
  /** Products with stock, 3 or less. */
  z.object({
    kind: z.literal('running_low'),
    count: Count,
    items: z.array(
      z.object({
        productId: z.number().int(),
        name: z.string(),
        unit: ProductUnit,
        onHandMilli: z.number().int(),
      }),
    ),
  }),
  /** Today has not been closed yet. */
  z.object({ kind: z.literal('day_not_closed'), businessDate: BusinessDate }),
]);
export type AttentionItem = z.infer<typeof AttentionItem>;

export const AttentionResponse = z.object({ items: z.array(AttentionItem) });
export type AttentionResponse = z.infer<typeof AttentionResponse>;

export const getDashboardAttention = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/dashboard/attention`,
  response: { 200: AttentionResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'dashboard:view',
});

export const getDashboardSummary = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/dashboard/summary`,
  request: { query: DashboardRangeQuery },
  response: { 200: DashboardSummaryResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'dashboard:view',
});

/** `date` after today: 400. */
export const getTopProducts = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/dashboard/top-products`,
  request: { query: DashboardDateQuery },
  response: { 200: TopProductsResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'dashboard:view',
});

export const getSalesByHour = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/dashboard/sales-by-hour`,
  request: { query: DashboardDateQuery },
  response: { 200: SalesByHourResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'dashboard:view',
});

export const getMoneyFlow = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/dashboard/money-flow`,
  request: { query: DashboardRangeQuery },
  response: { 200: MoneyFlowResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'dashboard:view',
});
