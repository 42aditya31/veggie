import type { ProductsQuery } from '@vp/admin-contracts';

/** Product keys (03 B.8.2). Filters carry only defined values, so keys stay stable. */
export interface ProductsFilter {
  filter: ProductsQuery['filter'];
  q?: string;
}

export const categoryKeys = {
  all: ['categories'] as const,
};

export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (f: ProductsFilter) => [...productKeys.lists(), f] as const,
  detail: (id: number) => [...productKeys.all, 'detail', id] as const,
};
