import { useQuery } from '@tanstack/react-query';
import { getSessionOptions } from '@vp/pos-contracts';

import { request } from '@/shared/api/client';
import { sessionKeys } from '@/shared/api/query-keys';

/** `GET /session/options`: counters and active cashiers; SSE refreshes it (05 §C.2.2). */
export function useSessionOptions() {
  return useQuery({
    queryKey: sessionKeys.options,
    queryFn: ({ signal }) => request(getSessionOptions, { signal }),
    staleTime: 0,
  });
}
