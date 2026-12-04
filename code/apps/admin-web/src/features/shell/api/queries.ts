import { useQuery } from '@tanstack/react-query';
import { listActivity } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { activityKeys, type ActivityFilter } from './keys';

/** #90, newest first. The bell asks for `{limit: 12}`; the live counter feed for `sale,edit,pos` × 8. */
export function useActivityQuery(filter: ActivityFilter) {
  return useQuery({
    queryKey: activityKeys.list(filter),
    queryFn: ({ signal }) =>
      apiRequest(listActivity, { query: { types: filter.types, limit: filter.limit }, signal }),
    staleTime: 15_000,
  });
}
