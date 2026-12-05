import { applyUpdate } from '@/shared/lib/update';

import { useUiStore } from '../stores/ui-store';
import styles from './UpdatePill.module.css';

/**
 * "Update available · reload" (05 §B.14, 13 §10 copy): tonal when available, amber when required.
 * Disabled while anything is open, because a reload would drop the bill (the cart is not kept).
 */
export function UpdatePill() {
  const available = useUiStore((s) => s.updateAvailable);
  const required = useUiStore((s) => s.updateRequired);
  const busy = useUiStore(
    (s) =>
      s.panel.kind !== 'none' ||
      s.history.kind !== 'closed' ||
      s.modal.kind !== 'none' ||
      s.popover.kind !== 'none',
  );
  if (!available && !required) return null;
  return (
    <button
      type="button"
      className={required ? styles.required : styles.available}
      disabled={busy}
      onClick={applyUpdate}
    >
      Update available · reload
    </button>
  );
}
