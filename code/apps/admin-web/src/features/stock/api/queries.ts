import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getStockOverview, listMismatches, listWastage } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { stockKeys } from './keys';

/** #20: KPIs and tracked products. */
export function useStockOverviewQuery() {
  return useQuery({
    queryKey: stockKeys.overview(),
    queryFn: ({ signal }) => apiRequest(getStockOverview, { signal }),
    staleTime: 30_000,
  });
}

/** #23: one business date's wastage, newest first, page by page. */
export function useWastageQuery(date: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: stockKeys.wastage(date),
    queryFn: ({ signal, pageParam }) =>
      apiRequest(listWastage, {
        query: { date, ...(pageParam === null ? {} : { cursor: pageParam }) },
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
    enabled,
  });
}

/** #24: products the counter sold below zero. */
export function useMismatchesQuery(enabled: boolean) {
  return useQuery({
    queryKey: stockKeys.mismatches(),
    queryFn: ({ signal }) => apiRequest(listMismatches, { signal }),
    staleTime: 30_000,
    enabled,
  });
}
