import { useMutation } from '@tanstack/react-query';
import {
  login,
  type LoginRequest,
  logout,
  type OwnerRecoveryRequest,
  recoverOwnerPin,
} from '@vp/admin-contracts';

import { apiRequest } from '@/shared/api';

/** Every outcome is shown on the sign-in card, so the global handler stays out (03 B.11). */
const LOGIN_HANDLED = [
  'VALIDATION_FAILED',
  'INVALID_CREDENTIALS',
  'LOCKED',
  'RATE_LIMITED',
  'FORBIDDEN',
  'UNAUTHENTICATED',
  'NETWORK',
  'INTERNAL',
  'BUSY_RETRY',
  'CONTRACT_MISMATCH',
] as const;

export function useLoginMutation() {
  return useMutation({
    mutationFn: (body: LoginRequest) => apiRequest(login, { body }),
    meta: { handledCodes: LOGIN_HANDLED },
  });
}

/** #2. Always 204 for a known or ended session; network and 5xx fall to the global error toast. */
export function useLogoutMutation() {
  return useMutation({ mutationFn: () => apiRequest(logout) });
}

/** Every outcome of the reset is shown on its card too (spec 17 §2.5). */
const RECOVERY_HANDLED = [
  'VALIDATION_FAILED',
  'FORBIDDEN',
  'RATE_LIMITED',
  'UNAUTHENTICATED',
  'NETWORK',
  'INTERNAL',
  'BUSY_RETRY',
  'CONTRACT_MISMATCH',
] as const;

/** #100: owner PIN reset with the setup key. 204, then the owner signs in with the new PIN. */
export function useRecoverOwnerPinMutation() {
  return useMutation({
    mutationFn: (body: OwnerRecoveryRequest) => apiRequest(recoverOwnerPin, { body }),
    meta: { handledCodes: RECOVERY_HANDLED },
  });
}
