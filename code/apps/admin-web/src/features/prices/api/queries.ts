import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listPrices, previewDailyCosts, type DailyCostsRequest } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { pricesKeys, type PricesFilter } from './keys';

/** #9. Search and category run on the server; the summary always covers every product. */
export function usePricesQuery(filter: PricesFilter) {
  return useQuery({
    queryKey: pricesKeys.list(filter),
    queryFn: ({ signal }) =>
      apiRequest(listPrices, { query: { categoryId: filter.categoryId, q: filter.q }, signal }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

/** #10: server-computed rows for the review (both roles) and the Manager's live prices. */
export function usePreviewQuery(items: DailyCostsRequest['items'], enabled: boolean) {
  return useQuery({
    queryKey: pricesKeys.preview(items),
    queryFn: ({ signal }) => apiRequest(previewDailyCosts, { body: { items }, signal }),
    enabled: enabled && items.length > 0,
    staleTime: 0,
    retry: false,
  });
}
