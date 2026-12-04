import { useQuery } from '@tanstack/react-query';
import { getDashboardAttention } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

export const dashboardKeys = {
  all: ['dashboard'] as const,
  attention: () => [...dashboardKeys.all, 'attention'] as const,
};

/** #5 "Needs attention" (30 s; SSE-driven). */
export function useAttentionQuery() {
  return useQuery({
    queryKey: dashboardKeys.attention(),
    queryFn: ({ signal }) => apiRequest(getDashboardAttention, { signal }),
    staleTime: 30_000,
  });
}
