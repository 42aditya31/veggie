import { ErrorEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  CategoriesResponse,
  CreateProductRequest,
  ProductDto,
  ProductsResponse,
  updateProduct,
  UpdateProductRequest,
  UpdateMarginsRequest,
  UpdateMarginsResponse,
} from '../src';
import { productsFixtures } from '../src/fixtures';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('product descriptors (04 §C.4)', () => {
  it('edits under If-Match', () => {
    expect(updateProduct.ifMatch).toBe(true);
  });
});

describe('"New product" validation order [Confirmed]', () => {
  const valid = {
    name: 'Tomato',
    costPaise: 2_800,
    marginPct: 40,
    categoryId: 1,
    unit: 'kg',
    trackStock: true,
  };

  it.each([
    [{ name: ' ', costPaise: 0 }, 'Add a name.'],
    [{ costPaise: 0, marginPct: -1 }, "Add today's cost."],
    [{ marginPct: 1_001 }, 'Set the margin.'],
  ])('%j', (change, message) => {
    expect(firstMessage(CreateProductRequest.safeParse({ ...valid, ...change }))).toBe(message);
  });
});

describe('product photos (spec 16 §3.3)', () => {
  const pair = (n: number) => ({
    fileId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    thumbFileId: `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`,
  });

  it('takes up to three photos, main first', () => {
    expect(UpdateProductRequest.safeParse({ photos: [pair(1), pair(2), pair(3)] }).success).toBe(
      true,
    );
    expect(UpdateProductRequest.safeParse({ photos: [] }).success).toBe(true);
  });

  it('refuses a fourth photo', () => {
    expect(
      firstMessage(
        UpdateProductRequest.safeParse({ photos: [pair(1), pair(2), pair(3), pair(4)] }),
      ),
    ).toBe('Up to 3 photos.');
  });

  it('refuses a file used twice', () => {
    const one = pair(1);
    expect(
      firstMessage(
        UpdateProductRequest.safeParse({ photos: [one, { ...pair(2), fileId: one.fileId }] }),
      ),
    ).toBe('Add the photos again.');
  });
});

describe('"Save margins"', () => {
  it.each([
    [{ items: [] }, 'Fill a margin for every product'],
    [{ items: [{ productId: 1, marginPct: -5 }] }, 'Fill a margin for every product'],
    [
      {
        items: [
          { productId: 1, marginPct: 40 },
          { productId: 1, marginPct: 45 },
        ],
      },
      'Refresh and try again.',
    ],
  ])('%j', (body, message) => {
    expect(firstMessage(UpdateMarginsRequest.safeParse(body))).toBe(message);
  });
});

describe('product fixtures', () => {
  it('parse with their schemas', () => {
    const f = productsFixtures;
    expect(() => CategoriesResponse.parse(f.categoriesResponse)).not.toThrow();
    expect(() => ProductDto.parse(f.productForOwner)).not.toThrow();
    expect(ProductDto.parse(f.productForManager)).not.toHaveProperty('costPaise');
    expect(() => ProductsResponse.parse(f.listResponse)).not.toThrow();
    expect(() => CreateProductRequest.parse(f.createRequest)).not.toThrow();
    expect(() => UpdateMarginsRequest.parse(f.marginsRequest)).not.toThrow();
    expect(() => UpdateMarginsResponse.parse(f.marginsResponse)).not.toThrow();
    for (const envelope of [f.priceAboveMrp422, f.mrpBelowPrice422]) {
      expect(() => ErrorEnvelope.parse(envelope)).not.toThrow();
    }
  });
});
