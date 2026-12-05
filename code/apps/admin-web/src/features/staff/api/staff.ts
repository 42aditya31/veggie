import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createManagerLogin,
  getPermissionMatrix,
  type CreateManagerRequest,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

export const staffKeys = { matrix: ['permissions', 'matrix'] as const };

/** #83: the enforced role → permission map. */
export function usePermissionMatrixQuery(enabled: boolean) {
  return useQuery({
    queryKey: staffKeys.matrix,
    queryFn: ({ signal }) => apiRequest(getPermissionMatrix, { signal }),
    staleTime: Infinity,
    enabled,
  });
}

/** #84 "Add manager login": the answer carries the PIN once, so it is never cached. */
export function useCreateManager() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateManagerRequest) => apiRequest(createManagerLogin, { body }),
    meta: {
      handledCodes: [
        'VALIDATION_FAILED',
        'NOT_FOUND',
        'DUPLICATE_ADMIN_MOBILE',
        'EMPLOYEE_INACTIVE',
        'EMPLOYEE_ALREADY_HAS_LOGIN',
      ],
    },
    gcTime: 0,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['staff'] });
    },
  });
}
