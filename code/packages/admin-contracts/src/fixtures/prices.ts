import type {
  AvailabilityResponse,
  DailyCostsPreviewResponse,
  DailyCostsRequest,
  DailyCostsResponse,
  PricesResponse,
} from '../prices';

/** Example data for the price endpoints (13 §9): Tomato's cost goes from ₹28 to ₹30. */
const tomatoRow = {
  productId: 1,
  name: 'Tomato',
  nameHi: 'Tamatar',
  nameDev: '',
  unit: 'kg',
  categoryId: 1,
  icon: 'tomato',
  pricePaise: 3_900,
  trackStock: true,
  onHandMilli: 18_500,
  available: true,
  updatedToday: false,
  priceChangedAt: '2026-12-01T03:30:00.000Z',
  version: 1_794_900_000_000,
} as const;
const tomatoPreview = {
  productId: 1,
  counted: true,
  oldPricePaise: 3_900,
  newPricePaise: 4_200,
  priceChanges: true,
  bigChange: false,
  mrpExceeded: false,
} as const;

export const pricesFixtures = {
  listResponse: {
    items: [{ ...tomatoRow, costPaise: 2_800, marginPct: 40 }],
    summary: { updatedToday: 0, total: 1 },
  } satisfies PricesResponse,
  /** The Manager gets no cost and no margin (04 §E.5). */
  listForManager: {
    items: [tomatoRow],
    summary: { updatedToday: 0, total: 1 },
  } satisfies PricesResponse,
  dailyCostsRequest: {
    items: [{ productId: 1, costPaise: 3_000 }],
  } satisfies DailyCostsRequest,
  previewResponse: {
    items: [{ ...tomatoPreview, oldCostPaise: 2_800, newCostPaise: 3_000 }],
    summary: { costsEntered: 1, pricesChange: 1, bigChanges: 0 },
  } satisfies DailyCostsPreviewResponse,
  previewForManager: {
    items: [tomatoPreview],
    summary: { costsEntered: 1, pricesChange: 1, bigChanges: 0 },
  } satisfies DailyCostsPreviewResponse,
  saveResponse: {
    saved: [{ productId: 1, costPaise: 3_000, pricePaise: 4_200, priceChanged: true }],
    skipped: [],
    summary: { saved: 1, pricesChanged: 1 },
  } satisfies DailyCostsResponse,
  availabilityResponse: {
    productId: 5,
    available: false,
    version: 1_794_900_000_000,
  } satisfies AvailabilityResponse,
};
