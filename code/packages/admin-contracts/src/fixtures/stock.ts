import type {
  CountStockRequest,
  CountStockResponse,
  MismatchesResponse,
  ReceiveStockRequest,
  ReceiveStockResponse,
  RecordWastageRequest,
  RecordWastageResponse,
  StockOverviewResponse,
  WastageResponse,
} from '../stock';

/** Example data for the stock endpoints (13 §9): 5 kg of Tomato received, 1.5 kg spoiled. */
export const stockFixtures = {
  overviewResponse: {
    kpis: {
      stockValueAtCostPaise: 51_800,
      trackedCount: 1,
      runningLow: { count: 0, names: [] },
      wastageToday: { costPaise: 4_200, entries: 1 },
      mismatchCount: 1,
    },
    items: [
      {
        productId: 1,
        name: 'Tomato',
        nameHi: 'Tamatar',
        unit: 'kg',
        icon: 'placeholder',
        onHandMilli: 18_500,
        mismatch: true,
      },
    ],
  } satisfies StockOverviewResponse,
  /** No stock value and no wastage cost for the Manager (04 §E.5, review F-15). */
  overviewForManager: {
    kpis: {
      trackedCount: 1,
      runningLow: { count: 0, names: [] },
      wastageToday: { entries: 1 },
      mismatchCount: 1,
    },
    items: [
      {
        productId: 1,
        name: 'Tomato',
        nameHi: 'Tamatar',
        unit: 'kg',
        icon: 'tomato',
        onHandMilli: 18_500,
        mismatch: true,
      },
    ],
  } satisfies StockOverviewResponse,
  receiveRequest: { productId: 1, qtyMilli: 5_000 } satisfies ReceiveStockRequest,
  receiveResponse: {
    movementId: 412,
    product: { id: 1, onHandMilli: 23_500, mismatch: true },
  } satisfies ReceiveStockResponse,
  wastageRequest: {
    productId: 1,
    qtyMilli: 1_500,
    reason: 'spoiled',
  } satisfies RecordWastageRequest,
  wastageResponse: {
    wastageId: 8,
    costPaise: 4_200,
    product: { id: 1, onHandMilli: 22_000 },
  } satisfies RecordWastageResponse,
  wastageListResponse: {
    items: [
      {
        id: 8,
        productId: 1,
        productName: 'Tomato',
        unit: 'kg',
        qtyMilli: 1_500,
        reason: 'spoiled',
        costPaise: 4_200,
        createdAt: '2026-12-02T09:30:00.000Z',
        createdBy: { id: 1, name: 'Anil Shah' },
      },
    ],
    summary: { totalCostPaise: 4_200, entries: 1 },
    nextCursor: null,
  } satisfies WastageResponse,
  mismatchesResponse: {
    items: [
      {
        productId: 1,
        name: 'Tomato',
        unit: 'kg',
        onHandMilli: -2_000,
        mismatchSince: '2026-11-30',
      },
    ],
  } satisfies MismatchesResponse,
  countRequest: { productId: 1, countedMilli: 20_000 } satisfies CountStockRequest,
  countResponse: {
    countId: 3,
    previousMilli: -2_000,
    countedMilli: 20_000,
    deltaMilli: 22_000,
    product: { id: 1, onHandMilli: 20_000, mismatch: false },
  } satisfies CountStockResponse,
};
