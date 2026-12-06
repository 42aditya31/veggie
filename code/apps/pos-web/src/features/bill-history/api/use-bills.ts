import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getBill, listBills } from '@vp/pos-contracts';
import { useEffect, useState } from 'react';

import type { BillScope } from '@/features/shell';
import { request } from '@/shared/api/client';
import { billKeys } from '@/shared/api/query-keys';

/** The search box value, settled for 250 ms (05 §C.8.2). */
function useDebounced(value: string, ms: number): string {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => {
      setV(value);
    }, ms);
    return () => {
      clearTimeout(t);
    };
  }, [value, ms]);
  return v;
}

/** `GET /bills`: 50 a page, by scope and search; no date window (PB-OQ-5). */
export function useBills(scope: BillScope, q: string) {
  const search = useDebounced(q.trim().slice(0, 60), 250);
  return useInfiniteQuery({
    queryKey: [...billKeys.lists, { scope, q: search }],
    queryFn: ({ pageParam, signal }) =>
      request(listBills, {
        query: {
          scope,
          q: search === '' ? undefined : search,
          limit: 50,
          cursor: pageParam ?? undefined,
        },
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  });
}

/** `GET /bills/{billNo}`: the selected bill (05 §C.8.3). */
export function useBill(billNo: string | null) {
  return useQuery({
    queryKey: billKeys.detail(billNo ?? ''),
    queryFn: ({ signal }) => request(getBill, { params: { billNo: billNo ?? '' }, signal }),
    enabled: billNo !== null,
  });
}
