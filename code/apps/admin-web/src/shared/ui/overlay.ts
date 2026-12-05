import { type RefObject, useEffect, useRef } from 'react';

export const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open overlays, innermost last: only the top one answers Esc and Tab. */
const stack: symbol[] = [];

/**
 * Shared Drawer / Modal behaviour (03 B.14): focus moves in and returns to the opener; the page
 * behind gets `inert` (live regions marked `data-overlay-keep` stay readable); Esc and Tab are
 * caught on the document, so they still work when focus fell out of the dialog (e.g. its focused
 * button turned disabled). Nested overlays: only the innermost one reacts.
 */
export function useOverlay(
  layerRef: RefObject<HTMLElement | null>,
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const id = Symbol('overlay');
    stack.push(id);
    const opener = document.activeElement;
    const layer = layerRef.current;
    const dialog = dialogRef.current;
    (dialog?.querySelector<HTMLElement>(FOCUSABLE) ?? dialog)?.focus();

    const madeInert: Element[] = [];
    for (const child of document.body.children) {
      if (child === layer || child.hasAttribute('inert')) continue;
      if (child.hasAttribute('data-overlay-keep')) continue;
      child.setAttribute('inert', '');
      madeInert.push(child);
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (stack.at(-1) !== id || !dialog) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const head = items[0];
      const tail = items.at(-1);
      if (head === undefined || tail === undefined) return;
      const active = document.activeElement;
      if (!dialog.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? tail : head).focus();
      } else if (event.shiftKey && active === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && active === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      for (const child of madeInert) child.removeAttribute('inert');
      stack.splice(stack.indexOf(id), 1);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [layerRef, dialogRef]);
}
