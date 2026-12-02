import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';
import { ProductUnit } from './products';

/**
 * Dashboard (04 §C.2). So far #5, the list of things that need attention; the sales figures (#4,
 * #6–#8) come with the POS bills.
 */

const Paise = z.number().int();
const BusinessDate = z.iso.date();
const Count = z.number().int();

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
