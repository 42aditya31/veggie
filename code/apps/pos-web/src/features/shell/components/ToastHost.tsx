import { Icon } from '@vp/ui-tokens/icons';

import { useUiStore } from '../stores/ui-store';
import styles from './ToastHost.module.css';

/** One toast at a time, top centre (05 §C.11, POS v3 L243). */
export function ToastHost() {
  const toast = useUiStore((s) => s.toastMessage);
  return (
    <div className={styles.region} role="status" aria-live="polite">
      {toast !== null && (
        <div key={toast.id} className={styles.toast}>
          <span className={styles.icon}>
            <Icon name="info" />
          </span>
          {toast.text}
        </div>
      )}
    </div>
  );
}
