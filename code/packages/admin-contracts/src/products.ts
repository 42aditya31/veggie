import { Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, tooLongMessage } from './common';

/**
 * Categories and products #13–#19 (04 §C.4). Cost, margin and earnings (‡) are left out for
 * actors without `finance:view_cost_profit` (the Manager). Prices follow `priceFromCost`.
 */

const Version = z.number().int().nonnegative();

export const ProductUnit = z.enum(['kg', 'g', 'piece', 'bunch', 'dozen', 'packet']);
export type ProductUnit = z.infer<typeof ProductUnit>;

export const CategoriesResponse = z.object({
  items: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      icon: z.string(),
      sortOrder: z.number().int(),
    }),
  ),
});
export type CategoriesResponse = z.infer<typeof CategoriesResponse>;

export const ProductDto = z.object({
  id: z.number().int(),
  name: z.string(),
  /** The Hindi name in Latin letters ("Tamatar"). */
  nameHi: z.string(),
  /** The Devanagari name; '' in v1 (AB-OQ-7). */
  nameDev: z.string(),
  categoryId: z.number().int(),
  unit: ProductUnit,
  pricePaise: Paise,
  costPaise: Paise.optional(), // ‡
  marginPct: z.number().int().optional(), // ‡
  earnPerUnitPaise: Paise.optional(), // ‡ price − cost
  mrpPaise: Paise.nullable(),
  trackStock: z.boolean(),
  /** Null when stock is not tracked. */
  onHandMilli: z.number().int().nullable(),
  available: z.boolean(),
  favourite: z.boolean(),
  /** The counter sold more than the stock: count the shelf (04 §C.5). */
  mismatch: z.boolean(),
  /** The product's own icon, else its category's. */
  icon: z.string(),
  priceChangedAt: z.iso.datetime().nullable(),
  version: Version,
});
export type ProductDto = z.infer<typeof ProductDto>;

/** `412` details for #17: the product as it is now. */
export const ProductConflictDetails = z.object({ current: ProductDto });

export const ProductsQuery = z.object({
  filter: z.enum(['all', 'out_of_stock', 'not_tracked']).default('all'),
  /** Part of the name or Hindi name, any case. */
  q: z.string().trim().max(80).optional(),
});
export type ProductsQuery = z.infer<typeof ProductsQuery>;

export const ProductsResponse = z.object({
  items: z.array(ProductDto),
  /** Chip counts; they ignore `q`. */
  counts: z.object({
    all: z.number().int(),
    outOfStock: z.number().int(),
    notTracked: z.number().int(),
  }),
});
export type ProductsResponse = z.infer<typeof ProductsResponse>;

export const ProductIdParams = z.object({ id: z.coerce.number().int().positive() });

const NAME_MESSAGE = 'Add a name.';
const COST_MESSAGE = "Add today's cost.";
const MARGIN_MESSAGE = 'Set the margin.';
const CATEGORY_MESSAGE = 'Pick a category.';
const MRP_MESSAGE = 'Enter a valid MRP.';
const STOCK_MESSAGE = 'Enter the stock on hand.';

/** Up to ₹1,00,000 a unit, a sanity cap [Decision] (04 #11). */
export const MAX_UNIT_COST_PAISE = 10_000_000;
/** Margins from 0 to 1 000 % (04 #16). */
export const MAX_MARGIN_PCT = 1_000;

const name = freeText(1, 80, NAME_MESSAGE, tooLongMessage(80));
const nameHi = freeText(0, 80, tooLongMessage(80));
const costPaise = z
  .number({ error: COST_MESSAGE })
  .int(COST_MESSAGE)
  .positive(COST_MESSAGE)
  .max(MAX_UNIT_COST_PAISE, COST_MESSAGE);
const marginPct = z
  .number({ error: MARGIN_MESSAGE })
  .int(MARGIN_MESSAGE)
  .nonnegative(MARGIN_MESSAGE)
  .max(MAX_MARGIN_PCT, MARGIN_MESSAGE);
const categoryId = z
  .number({ error: CATEGORY_MESSAGE })
  .int(CATEGORY_MESSAGE)
  .positive(CATEGORY_MESSAGE);
const mrpPaise = z.number({ error: MRP_MESSAGE }).int(MRP_MESSAGE).positive(MRP_MESSAGE).nullable();

/** "New product" (#16): fields in the form's validation order. */
export const CreateProductRequest = z.object({
  name,
  costPaise,
  marginPct,
  nameHi: nameHi.optional(),
  categoryId,
  unit: ProductUnit,
  mrpPaise: mrpPaise.optional(),
  trackStock: z.boolean(),
  /** Opening stock, tracked products only; default 0. */
  onHandMilli: z
    .number({ error: STOCK_MESSAGE })
    .int(STOCK_MESSAGE)
    .nonnegative(STOCK_MESSAGE)
    .optional(),
  favourite: z.boolean().optional(),
});
export type CreateProductRequest = z.infer<typeof CreateProductRequest>;

/**
 * "Save product" (#17). Details need `products:edit_details`; cost and margin
 * `products:edit_pricing`; on-hand stock `stock:adjust`. A field the actor may not change
 * refuses the whole request (403).
 */
export const UpdateProductRequest = z.object({
  name: name.optional(),
  costPaise: costPaise.optional(),
  marginPct: marginPct.optional(),
  nameHi: nameHi.optional(),
  categoryId: categoryId.optional(),
  unit: ProductUnit.optional(),
  mrpPaise: mrpPaise.optional(),
  trackStock: z.boolean().optional(),
  favourite: z.boolean().optional(),
  /** The counted stock; recorded as a correction, tracked products only. */
  onHandMilli: z.number({ error: STOCK_MESSAGE }).int(STOCK_MESSAGE).optional(),
});
export type UpdateProductRequest = z.infer<typeof UpdateProductRequest>;

export const ArchiveProductResponse = z.object({
  id: z.number().int(),
  archivedAt: z.iso.datetime(),
});
export type ArchiveProductResponse = z.infer<typeof ArchiveProductResponse>;

const MARGINS_MESSAGE = 'Fill a margin for every product';

/** "Save margins" (#19): only the changed products, each once. */
export const UpdateMarginsRequest = z.object({
  items: z
    .array(
      z.object({
        productId: z
          .number({ error: MARGINS_MESSAGE })
          .int(MARGINS_MESSAGE)
          .positive(MARGINS_MESSAGE),
        marginPct: z
          .number({ error: MARGINS_MESSAGE })
          .int(MARGINS_MESSAGE)
          .nonnegative(MARGINS_MESSAGE)
          .max(MAX_MARGIN_PCT, MARGINS_MESSAGE),
      }),
      { error: MARGINS_MESSAGE },
    )
    .min(1, MARGINS_MESSAGE)
    .max(500, MARGINS_MESSAGE)
    .refine(
      (items) => new Set(items.map((i) => i.productId)).size === items.length,
      'Refresh and try again.',
    ),
});
export type UpdateMarginsRequest = z.infer<typeof UpdateMarginsRequest>;

export const UpdateMarginsResponse = z.object({
  changed: z.number().int(),
  items: z.array(
    z.object({
      productId: z.number().int(),
      marginPct: z.number().int(),
      pricePaise: Paise,
      priceChanged: z.boolean(),
    }),
  ),
});
export type UpdateMarginsResponse = z.infer<typeof UpdateMarginsResponse>;

export const listCategories = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/categories`,
  response: { 200: CategoriesResponse },
  errors: ['UNAUTHENTICATED'],
  auth: 'authenticated',
});

export const listProducts = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/products`,
  request: { query: ProductsQuery },
  response: { 200: ProductsResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED'],
  auth: 'authenticated',
});

export const getProduct = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/products/{id}`,
  request: { params: ProductIdParams },
  response: { 200: ProductDto },
  errors: ['UNAUTHENTICATED', 'NOT_FOUND'],
  auth: 'authenticated',
});

export const createProduct = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/products`,
  request: { body: CreateProductRequest },
  response: { 201: ProductDto },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'PRICE_ABOVE_MRP'],
  auth: 'products:edit_pricing',
});

export const updateProduct = defineAdminEndpoint({
  method: 'PATCH',
  path: `${ADMIN_API_PREFIX}/products/{id}`,
  request: { params: ProductIdParams, body: UpdateProductRequest },
  response: { 200: ProductDto },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRODUCT_ARCHIVED',
    'PRECONDITION_FAILED',
    'PRICE_ABOVE_MRP',
    'MRP_BELOW_PRICE',
    'PRODUCT_NOT_TRACKED',
    'PRODUCT_HAS_STOCK',
  ],
  auth: 'products:edit_details',
  ifMatch: true,
});

export const archiveProduct = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/products/{id}/archive`,
  request: { params: ProductIdParams },
  response: { 200: ArchiveProductResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'products:edit_pricing',
});

export const updateMargins = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/products/margin-updates`,
  request: { body: UpdateMarginsRequest },
  response: { 200: UpdateMarginsResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'PRODUCT_ARCHIVED',
    'PRICE_ABOVE_MRP',
  ],
  auth: 'products:edit_pricing',
});
