import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createManagerLogin,
  deactivateManager,
  getPermissionMatrix,
  getStaffOverview,
  resetManagerPin,
  type CreateManagerRequest,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

export const staffKeys = {
  matrix: ['permissions', 'matrix'] as const,
  /** The SSE map refreshes it on cashier and terminal events. */
  overview: ['staff', 'overview'] as const,
};

/** #82: the staff cards. */
export function useStaffOverviewQuery(enabled: boolean) {
  return useQuery({
    queryKey: staffKeys.overview,
    queryFn: ({ signal }) => apiRequest(getStaffOverview, { signal }),
    staleTime: 30_000,
    enabled,
  });
}

/** #85 "Reset PIN": the 6-digit PIN comes back once, so the answer is never cached. */
export function useResetManagerPin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => apiRequest(resetManagerPin, { params: { id } }),
    meta: { handledCodes: ['NOT_FOUND', 'RATE_LIMITED'] },
    gcTime: 0,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['staff'] });
    },
  });
}

/** #86 "Deactivate login". */
export function useDeactivateManager() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => apiRequest(deactivateManager, { params: { id } }),
    meta: { handledCodes: ['NOT_FOUND', 'CANNOT_DEACTIVATE_OWNER'] },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['staff'] });
    },
  });
}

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
