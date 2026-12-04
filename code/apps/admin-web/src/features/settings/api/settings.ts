import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changeOwnerApprovalPin,
  getSettings,
  updateSettings,
  type ChangeOwnerApprovalPinRequest,
  type UpdateSettingsRequest,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

export const settingsKeys = { all: ['settings'] as const };

/** #87: readable by both roles (receipt previews need it). */
export function useSettingsQuery() {
  return useQuery({
    queryKey: settingsKeys.all,
    queryFn: ({ signal }) => apiRequest(getSettings, { signal }),
    staleTime: 5 * 60_000,
  });
}

/** #88: dirty fields + If-Match; the answer becomes the cached settings. */
export function useUpdateSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ version, body }: { version: number; body: UpdateSettingsRequest }) =>
      apiRequest(updateSettings, { body, ifMatch: version }),
    meta: { handledCodes: ['VALIDATION_FAILED', 'PRECONDITION_FAILED'] },
    onSuccess: (saved) => {
      client.setQueryData(settingsKeys.all, saved);
    },
  });
}

/** #89 "Change owner approval PIN": PINs never cached (gcTime 0). */
export function useChangeApprovalPin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangeOwnerApprovalPinRequest) =>
      apiRequest(changeOwnerApprovalPin, { body }),
    meta: {
      handledCodes: [
        'VALIDATION_FAILED',
        'WRONG_PIN',
        'DUPLICATE_CASHIER_PIN',
        'LOCKED',
        'RATE_LIMITED',
      ],
    },
    gcTime: 0,
    // The PIN change bumps the settings version; pick it up even without SSE.
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: settingsKeys.all });
    },
  });
}
