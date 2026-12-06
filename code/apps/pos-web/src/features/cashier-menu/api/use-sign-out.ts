import { useMutation, useQueryClient } from '@tanstack/react-query';
import { signOut } from '@vp/pos-contracts';

import { useCartStore } from '@/features/cart';
import { usePaymentStore } from '@/features/payment';
import { useUiStore } from '@/features/shell';
import { useSessionStore } from '@/features/sign-in';
import { useScaleStore } from '@/hardware/scale';
import { request } from '@/shared/api/client';
import { sessionKeys } from '@/shared/api/query-keys';
import { isRetryableCommand } from '@/shared/api/retry';

/**
 * "Sign out · switch cashier" (05 §C.9, W2): the counter resets locally at once, then
 * `DELETE /session` goes in the background with one retry. A failed request is harmless: the next
 * sign-in on this device takes the session over (06 §C.3).
 */
export function useSignOut(): () => void {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => request(signOut, { timeoutMs: 5_000 }),
    retry: (count, error) => count < 1 && isRetryableCommand(error),
  });
  return () => {
    useUiStore.getState().closePopover();
    // Lines and customer go with the cashier ([Decision] fixes B6); tare too (PF-OQ-5).
    useCartStore.getState().resetForSignIn();
    usePaymentStore.getState().reset();
    useScaleStore.getState().clearTare();
    qc.removeQueries({ queryKey: sessionKeys.current });
    qc.removeQueries({ queryKey: sessionKeys.summary });
    useSessionStore.getState().signedOut();
    mutation.mutate();
  };
}
