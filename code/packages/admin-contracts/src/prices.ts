import { Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';
import { MAX_UNIT_COST_PAISE, ProductIdParams, ProductUnit } from './products';

/**
 * Daily costs and availability #9–#12 (04 §C.3). Costs and margins (‡) are left out for the
 * Manager, whose review therefore uses the server-computed preview (#10).
 */

export const PriceRow = z.object({
  productId: z.number().int(),
  name: z.string(),
  nameHi: z.string(),
  nameDev: z.string(),
  unit: ProductUnit,
  categoryId: z.number().int(),
  icon: z.string(),
  pricePaise: Paise,
  costPaise: Paise.optional(), // ‡ "Last cost"
  marginPct: z.number().int().optional(), // ‡
  trackStock: z.boolean(),
  onHandMilli: z.number().int().nullable(),
  available: z.boolean(),
  /** Priced today: the price changed today, or today's cost was entered (OD-24). */
  updatedToday: z.boolean(),
  priceChangedAt: z.iso.datetime().nullable(),
  version: z.number().int().nonnegative(),
});

export const PricesQuery = z.object({
  categoryId: z.coerce.number().int().positive().optional(),
  /** Part of the name or Hindi name, any case. */
  q: z.string().trim().max(80).optional(),
});
export type PricesQuery = z.infer<typeof PricesQuery>;

export const PricesResponse = z.object({
  items: z.array(PriceRow),
  /** "{updatedToday} of {total} updated today", over every listed product. */
  summary: z.object({ updatedToday: z.number().int(), total: z.number().int() }),
});
export type PricesResponse = z.infer<typeof PricesResponse>;

const COST_MESSAGE = "Enter today's cost.";

/** Today's costs (#10, #11): each product once. */
export const DailyCostsRequest = z.object({
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        costPaise: z
          .number({ error: COST_MESSAGE })
          .int(COST_MESSAGE)
          .positive(COST_MESSAGE)
          .max(MAX_UNIT_COST_PAISE, COST_MESSAGE),
      }),
    )
    .min(1)
    .max(500)
    .refine(
      (items) => new Set(items.map((i) => i.productId)).size === items.length,
      'Refresh and try again.',
    ),
});
export type DailyCostsRequest = z.infer<typeof DailyCostsRequest>;

export const DailyCostsPreviewResponse = z.object({
  items: z.array(
    z.object({
      productId: z.number().int(),
      /** False when the cost equals the current one: nothing would change (E1). */
      counted: z.boolean(),
      oldCostPaise: Paise.optional(), // ‡
      newCostPaise: Paise.optional(), // ‡
      oldPricePaise: Paise,
      newPricePaise: Paise,
      priceChanges: z.boolean(),
      /** More than 50 % from the current cost: the review highlights it (E3). */
      bigChange: z.boolean(),
      /** #11 would refuse the whole batch. */
      mrpExceeded: z.boolean(),
    }),
  ),
  summary: z.object({
    costsEntered: z.number().int(),
    pricesChange: z.number().int(),
    bigChanges: z.number().int(),
  }),
});
export type DailyCostsPreviewResponse = z.infer<typeof DailyCostsPreviewResponse>;

export const DailyCostsResponse = z.object({
  saved: z.array(
    z.object({
      productId: z.number().int(),
      costPaise: Paise.optional(), // ‡
      pricePaise: Paise,
      priceChanged: z.boolean(),
    }),
  ),
  /** Products whose cost was already this one. */
  skipped: z.array(z.number().int()),
  summary: z.object({ saved: z.number().int(), pricesChanged: z.number().int() }),
});
export type DailyCostsResponse = z.infer<typeof DailyCostsResponse>;

export const AvailabilityRequest = z.object({ available: z.boolean() });
export const AvailabilityResponse = z.object({
  productId: z.number().int(),
  available: z.boolean(),
  version: z.number().int().nonnegative(),
});
export type AvailabilityResponse = z.infer<typeof AvailabilityResponse>;

export const listPrices = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/prices`,
  request: { query: PricesQuery },
  response: { 200: PricesResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'prices:enter_daily_cost',
});

export const previewDailyCosts = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/prices/daily-costs/preview`,
  request: { body: DailyCostsRequest },
  response: { 200: DailyCostsPreviewResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'prices:enter_daily_cost',
});

export const saveDailyCosts = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/prices/daily-costs`,
  request: { body: DailyCostsRequest },
  response: { 200: DailyCostsResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRODUCT_ARCHIVED',
    'PRICE_ABOVE_MRP',
  ],
  auth: 'prices:enter_daily_cost',
});

export const setAvailability = defineAdminEndpoint({
  method: 'PUT',
  path: `${ADMIN_API_PREFIX}/products/{id}/availability`,
  request: { params: ProductIdParams, body: AvailabilityRequest },
  response: { 200: AvailabilityResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRODUCT_ARCHIVED',
    'PRODUCT_TRACKED',
  ],
  auth: 'prices:toggle_availability',
});
