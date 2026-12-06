import { useMutation, useQueryClient } from '@tanstack/react-query';
import { pairDevice } from '@vp/pos-contracts';

import { useRuntime, useUiStore } from '@/features/shell';
import { useSessionStore } from '@/features/sign-in';
import { request } from '@/shared/api/client';
import { ensureDeviceConfig } from '@/shared/api/queries';
import { deviceKeys } from '@/shared/api/query-keys';

/**
 * `POST /device/pairing` (05 §B.6.4). Credential class: never retried, a retry could use up a
 * single-use code (B.7.4).
 */
export function usePairDevice() {
  const qc = useQueryClient();
  const runtime = useRuntime();
  return useMutation({
    mutationFn: (pairingCode: string) =>
      request(pairDevice, { body: { pairingCode }, timeoutMs: 10_000 }),
    onSuccess: ({ terminal }) => {
      useSessionStore.getState().pairedAs(terminal.code);
      useUiStore.getState().toast(`Paired with ${terminal.name}`);
      // Pairing changed the device: load its config now (printer width, shop, UPI id).
      qc.removeQueries({ queryKey: deviceKeys.config });
      void ensureDeviceConfig(qc);
      runtime.startLive();
      useUiStore.getState().toSignIn(null);
    },
  });
}
