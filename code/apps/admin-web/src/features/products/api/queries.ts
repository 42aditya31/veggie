import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getProduct, listCategories, listProducts } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { categoryKeys, productKeys, type ProductsFilter } from './keys';

/** #13: the fixed 7 categories (OD-17), in `sortOrder`. */
export function useCategoriesQuery() {
  return useQuery({
    queryKey: categoryKeys.all,
    queryFn: ({ signal }) => apiRequest(listCategories, { signal }),
    staleTime: Infinity,
    select: (data) => [...data.items].sort((a, b) => a.sortOrder - b.sortOrder),
  });
}

/** #14: products with chip counts (the counts ignore `q`). */
export function useProductsQuery(f: ProductsFilter, enabled = true) {
  return useQuery({
    queryKey: productKeys.list(f),
    queryFn: ({ signal }) =>
      apiRequest(listProducts, {
        query: { filter: f.filter, ...(f.q === undefined ? {} : { q: f.q }) },
        signal,
      }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    enabled,
  });
}

/**
 * #15: one product for the drawer. Always refetched when the drawer opens: the form (and its
 * If-Match version) must come from the server's current copy, not an older cached one. A 404 is
 * never retried (B.10.2), so "removed" answers at once.
 */
export function useProductQuery(id: number | null) {
  return useQuery({
    queryKey: productKeys.detail(id ?? 0),
    queryFn: ({ signal }) => apiRequest(getProduct, { params: { id: id ?? 0 }, signal }),
    staleTime: 60_000,
    refetchOnMount: 'always',
    enabled: id !== null,
  });
}
