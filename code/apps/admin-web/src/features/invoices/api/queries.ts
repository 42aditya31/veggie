import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getBill, listBills } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { billKeys, type BillsFilter } from './keys';

/** #31: newest first, 50 a page; `summary` covers the whole filter. */
export function useBillsQuery(f: BillsFilter, enabled = true) {
  return useInfiniteQuery({
    queryKey: billKeys.list(f),
    queryFn: ({ signal, pageParam }) =>
      apiRequest(listBills, {
        query: {
          ...f,
          ...(pageParam === null ? {} : { cursor: pageParam }),
        },
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 15_000,
    enabled,
  });
}

/** #32: the bill, its lines, payments, credit notes and reprint count. */
export function useBillQuery(billNo: string | null) {
  return useQuery({
    queryKey: billKeys.detail(billNo ?? ''),
    queryFn: ({ signal }) => apiRequest(getBill, { params: { billNo: billNo ?? '' }, signal }),
    staleTime: 15_000,
    enabled: billNo !== null,
    meta: { handledCodes: ['NOT_FOUND'] },
  });
}
