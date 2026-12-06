import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { lookupCustomers } from '@vp/pos-contracts';
import { useEffect, useState } from 'react';

import { request } from '@/shared/api/client';
import { customerKeys } from '@/shared/api/query-keys';

/**
 * `GET /customers/lookup` (05 §B.6.3, §C.5.3): from 4 digits, debounced 150 ms, the previous
 * request aborted by the next, previous matches kept while loading. An aid: errors just hide it.
 */
export function useCustomerLookup(digits: string) {
  const [debounced, setDebounced] = useState(digits);
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(digits);
    }, 150);
    return () => {
      clearTimeout(t);
    };
  }, [digits]);
  return useQuery({
    queryKey: [...customerKeys.all, 'lookup', debounced],
    queryFn: ({ signal }) =>
      request(lookupCustomers, { query: { digits: debounced }, signal, timeoutMs: 5_000 }),
    enabled: debounced.length >= 4,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  });
}
