import type {
  AvailabilityResponse,
  DailyCostsPreviewResponse,
  DailyCostsRequest,
  DailyCostsResponse,
  PricesResponse,
} from '../prices';

/** Example data for the price endpoints (13 §9): Tomato's cost goes from ₹28 to ₹30. */
export const pricesFixtures = {
  listResponse: {
    items: [
      {
        productId: 1,
        name: 'Tomato',
        nameHi: 'Tamatar',
        nameDev: '',
        unit: 'kg',
        categoryId: 1,
        icon: 'placeholder',
        pricePaise: 3_900,
        costPaise: 2_800,
        marginPct: 40,
        trackStock: true,
        onHandMilli: 18_500,
        available: true,
        updatedToday: false,
        priceChangedAt: '2026-12-01T03:30:00.000Z',
        version: 1_794_900_000_000,
      },
    ],
    summary: { updatedToday: 0, total: 1 },
  } satisfies PricesResponse,
  dailyCostsRequest: {
    items: [{ productId: 1, costPaise: 3_000 }],
  } satisfies DailyCostsRequest,
  previewResponse: {
    items: [
      {
        productId: 1,
        counted: true,
        oldCostPaise: 2_800,
        newCostPaise: 3_000,
        oldPricePaise: 3_900,
        newPricePaise: 4_200,
        priceChanges: true,
        bigChange: false,
        mrpExceeded: false,
      },
    ],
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
