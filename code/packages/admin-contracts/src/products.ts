import { Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, tooLongMessage } from './common';

/**
 * Categories and products #13–#19 (04 §C.4). Cost, margin and earnings (‡) are left out for
 * actors without `finance:view_cost_profit` (the Manager). Prices follow `priceFromCost`.
 */

const Version = z.number().int().nonnegative();

/**
 * One product photo (spec 16 §3): the square 1 024 px picture and its 256 px thumbnail, each a
 * stored file served by #99. The list order is the photo order; the first is the main photo.
 */
export const ProductPhoto = z.object({ fileId: z.uuid(), thumbFileId: z.uuid() });
export type ProductPhoto = z.infer<typeof ProductPhoto>;
/** A product has at most three photos: the main one and two more (design "Photos" card). */
export const MAX_PRODUCT_PHOTOS = 3;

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
  /** Up to three, main first; [] when the product has none (spec 16). */
  photos: z.array(ProductPhoto),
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
const PHOTOS_MESSAGE = 'Add the photos again.';
/** The product's whole photo list, main first; each pair is an upload from #98 (spec 16 §3.3). */
const photos = z
  .array(ProductPhoto, { error: PHOTOS_MESSAGE })
  .max(MAX_PRODUCT_PHOTOS, `Up to ${String(MAX_PRODUCT_PHOTOS)} photos.`)
  .refine((list) => {
    const ids = list.flatMap((p) => [p.fileId, p.thumbFileId]);
    return new Set(ids).size === ids.length;
  }, PHOTOS_MESSAGE);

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
  photos: photos.optional(),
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
  /** The whole photo list; leave it out to keep the photos ([] removes them all). */
  photos: photos.optional(),
});
export type UpdateProductRequest = z.infer<typeof UpdateProductRequest>;

/** #98: the two files just stored; they join a product when it is saved with them. */
export const ProductPhotoUploadResponse = ProductPhoto;
export type ProductPhotoUploadResponse = z.infer<typeof ProductPhotoUploadResponse>;
export const ProductPhotoParams = z.object({ fileId: z.uuid() });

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

/**
 * #98: `multipart/form-data` with two files, `photo` (the square 1 024 px JPEG) and `thumb` (its
 * 256 px thumbnail), each JPG or PNG up to 5 MB (spec 16 §3.2). The browser crops and sizes them;
 * the server only checks and stores.
 */
export const uploadProductPhoto = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/product-photos`,
  response: { 201: ProductPhotoUploadResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'FILE_TOO_LARGE',
    'FILE_TYPE_NOT_ALLOWED',
    'RATE_LIMITED',
  ],
  auth: 'products:edit_details',
});

/** #99: a product photo or thumbnail's bytes (spec 16 §3.2); files never change, so cached long. */
export const getProductPhoto = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/product-photos/{fileId}`,
  request: { params: ProductPhotoParams },
  response: { 200: z.unknown() },
  errors: ['UNAUTHENTICATED', 'NOT_FOUND'],
  auth: 'authenticated',
});
