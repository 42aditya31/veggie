import { useEffect } from 'react';

import { useUiStore } from '../stores/ui-store';
import { dispatchKeyAction } from './key-bus';
import { resolveKey } from './keymap';

const isTyping = (el: Element | null): boolean =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** The one global `keydown` listener (05 §B.11.1), installed once by the App. */
export function useGlobalKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUiStore.getState();
      const action = resolveKey(e, {
        blocking: ui.blocking.kind === 'connectivity',
        screen: ui.screen.kind,
        popoverOpen: ui.popover.kind !== 'none',
        typing: isTyping(document.activeElement),
        searchFocused: document.activeElement?.getAttribute('data-search') === 'products',
        modal: ui.modal.kind,
        weightSource: ui.modal.kind === 'weightEntry' ? ui.modal.source : null,
        panel: ui.panel.kind,
      });
      if (action === null) return;
      if (action.type === 'swallow') {
        e.preventDefault();
        return;
      }
      if (action.type === 'closePopover') {
        e.preventDefault();
        ui.closePopover();
        return;
      }
      if (action.type === 'toast') {
        e.preventDefault();
        ui.toast(action.text);
        return;
      }
      if (action.type === 'paymentBack') {
        e.preventDefault();
        ui.closePanel();
        return;
      }
      if (dispatchKeyAction(action)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);
}
