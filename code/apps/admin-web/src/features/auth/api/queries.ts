import { useQuery } from '@tanstack/react-query';
import { me } from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

import { authKeys } from './keys';

/** The signed-in user, permissions and session (#3). Fetched once; a 401 means "not signed in". */
export function useMeQuery() {
  return useQuery({
    queryKey: authKeys.me,
    queryFn: ({ signal }) => apiRequest(me, { signal }),
    staleTime: Infinity,
  });
}
