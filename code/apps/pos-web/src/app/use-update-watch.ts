import { useEffect } from 'react';

import { type UiState, useUiStore } from '@/features/shell';
import { applyUpdate } from '@/shared/lib/update';

/** Nothing would be lost by a reload: no bill open, nothing on screen above the base (05 §B.14). */
export function isIdle(s: UiState): boolean {
  if (s.blocking.kind !== 'none') return false;
  if (s.screen.kind === 'pairing' || s.screen.kind === 'signIn') return true;
  return (
    s.screen.kind === 'billing' &&
    s.panel.kind === 'none' &&
    s.history.kind === 'closed' &&
    s.modal.kind === 'none' &&
    s.popover.kind === 'none'
  );
}

/**
 * `updateRequired` reloads by itself at the next idle moment (05 §B.14) — only once a new bundle
 * is waiting (`updateAvailable`), so a server asking for a version not yet deployed cannot put
 * the counter into a reload loop; the amber pill still lets the cashier reload by hand.
 */
export function useUpdateWatch(): void {
  useEffect(
    () =>
      useUiStore.subscribe((s) => {
        if (s.updateRequired && s.updateAvailable && isIdle(s)) applyUpdate();
      }),
    [],
  );
}
