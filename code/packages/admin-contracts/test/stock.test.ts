import { describe, expect, it } from 'vitest';

import {
  countStock,
  CountStockRequest,
  CountStockResponse,
  MismatchesResponse,
  receiveStock,
  ReceiveStockRequest,
  ReceiveStockResponse,
  RecordWastageRequest,
  RecordWastageResponse,
  recordWastage,
  StockOverviewResponse,
  WastageResponse,
} from '../src';
import { stockFixtures } from '../src/fixtures';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('stock descriptors and messages (04 §C.5)', () => {
  it('take an Idempotency-Key for every stock change', () => {
    for (const endpoint of [receiveStock, recordWastage, countStock]) {
      expect(endpoint.idempotency).toBe('header');
    }
  });

  it.each([
    [ReceiveStockRequest, { productId: 1, qtyMilli: 0 }, 'Enter the quantity received.'],
    [
      RecordWastageRequest,
      { productId: 1, qtyMilli: -1, reason: 'spoiled' },
      'Enter the quantity.',
    ],
    [CountStockRequest, { productId: 1, countedMilli: -1 }, 'Enter the counted quantity'],
  ])('refuse a wrong quantity (%#)', (schema, body, message) => {
    expect(firstMessage(schema.safeParse(body))).toBe(message);
  });
});

describe('stock fixtures', () => {
  it('parse with their schemas', () => {
    const f = stockFixtures;
    expect(() => StockOverviewResponse.parse(f.overviewResponse)).not.toThrow();
    expect(() => ReceiveStockRequest.parse(f.receiveRequest)).not.toThrow();
    expect(() => ReceiveStockResponse.parse(f.receiveResponse)).not.toThrow();
    expect(() => RecordWastageRequest.parse(f.wastageRequest)).not.toThrow();
    expect(() => RecordWastageResponse.parse(f.wastageResponse)).not.toThrow();
    expect(() => WastageResponse.parse(f.wastageListResponse)).not.toThrow();
    expect(() => MismatchesResponse.parse(f.mismatchesResponse)).not.toThrow();
    expect(() => CountStockRequest.parse(f.countRequest)).not.toThrow();
    expect(() => CountStockResponse.parse(f.countResponse)).not.toThrow();
  });
});
