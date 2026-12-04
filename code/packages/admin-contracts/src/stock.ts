import { BusinessDate, cursorPage, Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';
import { ProductUnit } from './products';

/**
 * Stock & wastage #20–#25 (04 §C.5). Changes are deltas under a row lock; Admin adjustments
 * never set the mismatch flag, only count & correct clears it (AB-OQ-3). The stock value (‡) is
 * left out for the Manager; wastage costs are shown to everyone (AB-OQ-12).
 */

export const WastageReason = z.enum([
  'spoiled',
  'damaged',
  'free_sample',
  'count_correction',
  'self_use',
]);
export type WastageReason = z.infer<typeof WastageReason>;

/** A tracked product's stock after a change. */
const StockAfter = z.object({
  id: z.number().int(),
  /** Null for products whose stock is not counted. */
  onHandMilli: z.number().int().nullable(),
});

export const StockOverviewResponse = z.object({
  kpis: z.object({
    stockValueAtCostPaise: Paise.optional(), // ‡ negative stock counts as none
    trackedCount: z.number().int(),
    /** Tracked with 3 or less on hand, zero and negative included. */
    runningLow: z.object({ count: z.number().int(), names: z.array(z.string()) }),
    wastageToday: z.object({
      costPaise: Paise.optional(), // ‡ left out for the Manager (review PR #1, F-15)
      entries: z.number().int(),
    }),
    mismatchCount: z.number().int(),
  }),
  /** Tracked products in catalogue order. */
  items: z.array(
    z.object({
      productId: z.number().int(),
      name: z.string(),
      nameHi: z.string(),
      unit: ProductUnit,
      icon: z.string(),
      onHandMilli: z.number().int(),
      mismatch: z.boolean(),
    }),
  ),
});
export type StockOverviewResponse = z.infer<typeof StockOverviewResponse>;

/** Up to 10 000 units in one go, a sanity cap [Decision] (04 #21). */
const MAX_QTY_MILLI = 10_000_000;
const RECEIVED_MESSAGE = 'Enter the quantity received.';
const QUANTITY_MESSAGE = 'Enter the quantity.';
const COUNTED_MESSAGE = 'Enter the counted quantity';

/** "Add to stock" (#21): quantities in milli-units (kg for gram-sold items). */
export const ReceiveStockRequest = z.object({
  productId: z.number().int().positive(),
  qtyMilli: z
    .number({ error: RECEIVED_MESSAGE })
    .int(RECEIVED_MESSAGE)
    .positive(RECEIVED_MESSAGE)
    .max(MAX_QTY_MILLI, RECEIVED_MESSAGE),
});
export type ReceiveStockRequest = z.infer<typeof ReceiveStockRequest>;

export const ReceiveStockResponse = z.object({
  movementId: z.number().int(),
  product: StockAfter.extend({ mismatch: z.boolean() }),
});
export type ReceiveStockResponse = z.infer<typeof ReceiveStockResponse>;

/** "Save wastage" (#22): any product, at its current cost. */
export const RecordWastageRequest = z.object({
  productId: z.number().int().positive(),
  qtyMilli: z
    .number({ error: QUANTITY_MESSAGE })
    .int(QUANTITY_MESSAGE)
    .positive(QUANTITY_MESSAGE)
    .max(MAX_QTY_MILLI, QUANTITY_MESSAGE),
  reason: WastageReason,
});
export type RecordWastageRequest = z.infer<typeof RecordWastageRequest>;

export const RecordWastageResponse = z.object({
  wastageId: z.number().int(),
  costPaise: Paise.optional(), // ‡
  product: StockAfter,
});
export type RecordWastageResponse = z.infer<typeof RecordWastageResponse>;

export const WastageQuery = z.object({
  /** A business date; default today. */
  date: BusinessDate.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z
    .string()
    .regex(/^[1-9]\d{0,15}$/)
    .optional(),
});
export type WastageQuery = z.infer<typeof WastageQuery>;

/** Newest first. */
export const WastageResponse = cursorPage(
  z.object({
    id: z.number().int(),
    productId: z.number().int(),
    productName: z.string(),
    unit: ProductUnit,
    qtyMilli: z.number().int(),
    reason: WastageReason,
    costPaise: Paise.optional(), // ‡
    createdAt: z.iso.datetime(),
    createdBy: z.object({ id: z.number().int(), name: z.string() }),
  }),
).extend({
  summary: z.object({ totalCostPaise: Paise.optional(), entries: z.number().int() }), // ‡
});
export type WastageResponse = z.infer<typeof WastageResponse>;

export const MismatchesResponse = z.object({
  /** Flagged products in catalogue order. */
  items: z.array(
    z.object({
      productId: z.number().int(),
      name: z.string(),
      unit: ProductUnit,
      onHandMilli: z.number().int(),
      /** The business date the counter first sold more than the stock. */
      mismatchSince: BusinessDate.nullable(),
    }),
  ),
});
export type MismatchesResponse = z.infer<typeof MismatchesResponse>;

/** "Count & correct" (#25): the counted number becomes the stock and clears the flag. */
export const CountStockRequest = z.object({
  productId: z.number().int().positive(),
  countedMilli: z
    .number({ error: COUNTED_MESSAGE })
    .int(COUNTED_MESSAGE)
    .nonnegative(COUNTED_MESSAGE),
});
export type CountStockRequest = z.infer<typeof CountStockRequest>;

export const CountStockResponse = z.object({
  countId: z.number().int(),
  previousMilli: z.number().int(),
  countedMilli: z.number().int(),
  deltaMilli: z.number().int(),
  product: z.object({
    id: z.number().int(),
    onHandMilli: z.number().int(),
    mismatch: z.literal(false),
  }),
});
export type CountStockResponse = z.infer<typeof CountStockResponse>;

const STOCK_CHANGE_ERRORS = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'PRODUCT_ARCHIVED',
  'PRODUCT_NOT_TRACKED',
  'IDEMPOTENCY_KEY_REUSED',
] as const;

export const getStockOverview = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/stock/overview`,
  response: { 200: StockOverviewResponse },
  errors: ['UNAUTHENTICATED'],
  auth: 'authenticated',
});

export const receiveStock = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/stock/receipts`,
  request: { body: ReceiveStockRequest },
  response: { 201: ReceiveStockResponse },
  errors: STOCK_CHANGE_ERRORS,
  auth: 'stock:adjust',
  idempotency: 'header',
});

export const recordWastage = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/stock/wastage`,
  request: { body: RecordWastageRequest },
  response: { 201: RecordWastageResponse },
  errors: STOCK_CHANGE_ERRORS,
  auth: 'stock:adjust',
  idempotency: 'header',
});

export const listWastage = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/stock/wastage`,
  request: { query: WastageQuery },
  response: { 200: WastageResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED'],
  auth: 'authenticated',
});

export const listMismatches = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/stock/mismatches`,
  response: { 200: MismatchesResponse },
  errors: ['UNAUTHENTICATED'],
  auth: 'authenticated',
});

export const countStock = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/stock/counts`,
  request: { body: CountStockRequest },
  response: { 201: CountStockResponse },
  errors: STOCK_CHANGE_ERRORS,
  auth: 'stock:adjust',
  idempotency: 'header',
});
