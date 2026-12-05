import { z } from 'zod';

import { definePosEndpoint, Instant, Paise, POS_API_PREFIX, Unit } from './common';

/** Catalogue endpoint #9 (06 §C.5). Never carries cost, margin, MRP or the stock mismatch flag. */

export const CatalogCategory = z.object({
  id: z.number().int(),
  name: z.string(),
  icon: z.string(),
  sortOrder: z.number().int(),
});

export const CatalogProduct = z.object({
  id: z.number().int(),
  name: z.string(),
  nameHi: z.string().nullable(),
  nameDev: z.string().nullable(),
  categoryId: z.number().int(),
  /** `g`: the price is per kg and quantities are grams (milli-kg), like `kg`. */
  unit: Unit,
  pricePaise: Paise,
  trackStock: z.boolean(),
  available: z.boolean(),
  favourite: z.boolean(),
  icon: z.string().nullable(),
  priceChangedAt: Instant.nullable(),
  /** Tracked products only. May be negative: tracked products stay sellable ([Confirmed] D10). */
  onHandMilli: z.number().int().nullable(),
  /** The "OUT" ribbon: an untracked product switched off (`!trackStock && !available`). */
  out: z.boolean(),
});
export type CatalogProduct = z.infer<typeof CatalogProduct>;

export const CatalogResponse = z.object({
  serverTime: Instant,
  categories: z.array(CatalogCategory),
  products: z.array(CatalogProduct),
});
export type CatalogResponse = z.infer<typeof CatalogResponse>;

export const getCatalog = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/catalog`,
  request: { headers: z.object({ 'if-none-match': z.string().optional() }) },
  response: { 200: CatalogResponse, 304: z.undefined() },
  errors: ['UNAUTHENTICATED', 'SESSION_ENDED', 'DEVICE_NOT_PAIRED'],
  auth: 'session',
});
