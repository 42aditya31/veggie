import { registerSW } from 'virtual:pwa-register';

import { useUiStore } from '@/features/shell';
import { setUpdateApplier } from '@/shared/lib/update';

/** The service worker in prompt mode (05 §B.2.4): a new bundle waits for the cashier (B.14). */
export function registerPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  const updateSW = registerSW({
    onNeedRefresh() {
      useUiStore.getState().setUpdateAvailable();
    },
  });
  setUpdateApplier(() => {
    void updateSW(true);
  });
}
