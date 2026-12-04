import { describe, expect, it } from 'vitest';

import {
  AvailabilityResponse,
  DailyCostsPreviewResponse,
  DailyCostsRequest,
  DailyCostsResponse,
  PricesQuery,
  PricesResponse,
} from '../src';
import { pricesFixtures } from '../src/fixtures';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('daily costs', () => {
  it("asks for today's cost, above ₹0, each product once", () => {
    expect(
      firstMessage(DailyCostsRequest.safeParse({ items: [{ productId: 1, costPaise: 0 }] })),
    ).toBe("Enter today's cost.");
    expect(
      firstMessage(
        DailyCostsRequest.safeParse({
          items: [
            { productId: 1, costPaise: 100 },
            { productId: 1, costPaise: 200 },
          ],
        }),
      ),
    ).toBe('Refresh and try again.');
  });

  it('reads the category filter from the query string', () => {
    expect(PricesQuery.parse({ categoryId: '2' })).toEqual({ categoryId: 2 });
  });
});

describe('price fixtures', () => {
  it('parse with their schemas', () => {
    const f = pricesFixtures;
    expect(() => PricesResponse.parse(f.listResponse)).not.toThrow();
    expect(() => DailyCostsRequest.parse(f.dailyCostsRequest)).not.toThrow();
    expect(() => DailyCostsPreviewResponse.parse(f.previewResponse)).not.toThrow();
    expect(() => DailyCostsResponse.parse(f.saveResponse)).not.toThrow();
    expect(() => AvailabilityResponse.parse(f.availabilityResponse)).not.toThrow();
  });
});
