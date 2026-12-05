import type { CatalogProduct } from '@vp/pos-contracts';

export type CatalogTab = 'favourites' | number;

export interface CatalogIndex {
  all: readonly CatalogProduct[];
  favourites: readonly CatalogProduct[];
  byCategory: ReadonlyMap<number, readonly CatalogProduct[]>;
  searchIndex: readonly { product: CatalogProduct; key: string }[];
}

/** Built once per catalogue change (05 §B.13.2). Devanagari names are not searched ([Confirmed] L452). */
export function buildCatalogIndex(products: readonly CatalogProduct[]): CatalogIndex {
  const byCategory = new Map<number, CatalogProduct[]>();
  for (const p of products) {
    const list = byCategory.get(p.categoryId);
    if (list === undefined) byCategory.set(p.categoryId, [p]);
    else list.push(p);
  }
  return {
    all: products,
    favourites: products.filter((p) => p.favourite),
    byCategory,
    searchIndex: products.map((product) => ({
      product,
      key: `${product.name} ${product.nameHi ?? ''}`.toLowerCase(),
    })),
  };
}

/** Search text wins over the tab; then Favourites or one category (05 §C.3.3). */
export function visibleProducts(
  index: CatalogIndex,
  { tab, search }: { tab: CatalogTab; search: string },
): readonly CatalogProduct[] {
  const q = search.trim().toLowerCase();
  if (q !== '') return index.searchIndex.filter((e) => e.key.includes(q)).map((e) => e.product);
  if (tab === 'favourites') return index.favourites;
  return index.byCategory.get(tab) ?? [];
}
