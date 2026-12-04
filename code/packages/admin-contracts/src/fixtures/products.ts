import type { ErrorEnvelope } from '@vp/api-core';

import type {
  ArchiveProductResponse,
  CategoriesResponse,
  CreateProductRequest,
  ProductDto,
  ProductsResponse,
  UpdateMarginsRequest,
  UpdateMarginsResponse,
} from '../products';

/**
 * Example data for the product endpoints (13 §9): Tomato at ₹28 cost and 40 % margin sells at
 * ₹39. Icons are placeholders until the category seed lands with the design's icons.
 */

const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

const error = (code: string, message: string, details?: Record<string, unknown>) =>
  ({
    error: { code, message, requestId: REQUEST_ID, ...(details ? { details } : {}) },
  }) satisfies ErrorEnvelope;

const tomato = {
  id: 1,
  name: 'Tomato',
  nameHi: 'Tamatar',
  nameDev: '',
  categoryId: 1,
  unit: 'kg',
  pricePaise: 3_900,
  costPaise: 2_800,
  marginPct: 40,
  earnPerUnitPaise: 1_100,
  mrpPaise: null,
  trackStock: true,
  onHandMilli: 18_500,
  available: true,
  favourite: true,
  mismatch: false,
  icon: 'placeholder',
  priceChangedAt: '2026-12-02T03:30:00.000Z',
  version: 1_794_900_000_000,
} satisfies ProductDto;

const {
  costPaise: _cost,
  marginPct: _margin,
  earnPerUnitPaise: _earn,
  ...tomatoForManager
} = tomato;

export const productsFixtures = {
  /** Removing a product from the list (#18). */
  archiveResponse: {
    id: 1,
    archivedAt: '2026-12-02T06:00:00.000Z',
  } satisfies ArchiveProductResponse,
  categoriesResponse: {
    items: [
      { id: 1, name: 'Vegetables', icon: 'placeholder', sortOrder: 1 },
      { id: 2, name: 'Leafy', icon: 'placeholder', sortOrder: 2 },
    ],
  } satisfies CategoriesResponse,
  productForOwner: tomato,
  productForManager: tomatoForManager satisfies ProductDto,
  listResponse: {
    items: [tomato],
    counts: { all: 1, outOfStock: 0, notTracked: 0 },
  } satisfies ProductsResponse,
  createRequest: {
    name: 'Tomato',
    nameHi: 'Tamatar',
    categoryId: 1,
    unit: 'kg',
    costPaise: 2_800,
    marginPct: 40,
    trackStock: true,
    onHandMilli: 10_000,
  } satisfies CreateProductRequest,
  marginsRequest: { items: [{ productId: 1, marginPct: 50 }] } satisfies UpdateMarginsRequest,
  marginsResponse: {
    changed: 1,
    items: [{ productId: 1, marginPct: 50, pricePaise: 4_200, priceChanged: true }],
  } satisfies UpdateMarginsResponse,
  priceAboveMrp422: error('PRICE_ABOVE_MRP', 'Price goes above MRP ₹40. Lower the margin.', {
    productId: 1,
  }),
  mrpBelowPrice422: error('MRP_BELOW_PRICE', "MRP can't be below the selling price ₹39."),
};
