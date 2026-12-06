import type { CatalogProduct } from '@vp/pos-contracts';
import { describe, expect, it } from 'vitest';

import { buildCatalogIndex, visibleProducts } from './search';

const p = (
  id: number,
  name: string,
  nameHi: string | null,
  categoryId: number,
  favourite = false,
): CatalogProduct => ({
  id,
  name,
  nameHi,
  nameDev: null,
  categoryId,
  unit: 'kg',
  pricePaise: 3000,
  trackStock: false,
  available: true,
  favourite,
  icon: null,
  priceChangedAt: null,
  onHandMilli: null,
  out: false,
});
const products = [
  p(1, 'Potato', 'Aloo', 1, true),
  p(2, 'Paneer', null, 4),
  p(3, 'Tomato', 'Tamatar', 1),
];
const index = buildCatalogIndex(products);

describe('catalogue filters (05 §C.3.3, §B.13.2)', () => {
  it('shows favourites on the Favourites tab', () => {
    expect(visibleProducts(index, { tab: 'favourites', search: '' }).map((x) => x.id)).toEqual([1]);
  });

  it('shows one category on its tab', () => {
    expect(visibleProducts(index, { tab: 1, search: '' }).map((x) => x.id)).toEqual([1, 3]);
  });

  it('searches English and Hinglish names across all categories, ignoring case and spaces', () => {
    expect(visibleProducts(index, { tab: 4, search: '  ALOO ' }).map((x) => x.id)).toEqual([1]);
    expect(visibleProducts(index, { tab: 1, search: 'pan' }).map((x) => x.id)).toEqual([2]);
    expect(visibleProducts(index, { tab: 1, search: 'xyz' })).toEqual([]);
  });
});
