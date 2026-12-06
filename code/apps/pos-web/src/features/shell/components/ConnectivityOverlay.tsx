import { Icon } from '@vp/ui-tokens/icons';

import { formatTime } from '@/shared/lib/format';
import { PillButton } from '@/shared/ui/PillButton';

import { useRuntime } from '../runtime';
import { useUiStore } from '../stores/ui-store';
import styles from './ConnectivityOverlay.module.css';

/**
 * "Can't reach the server" (05 §C.12, ADR-007; copy C.16). Blocks the canvas and keeps every
 * layer underneath; Enter is "Try again" through the global keymap (priority 0).
 */
export function ConnectivityOverlay() {
  const blocking = useUiStore((s) => s.blocking);
  const { connectivity } = useRuntime();
  if (blocking.kind !== 'connectivity') return null;
  return (
    <div className={styles.scrim}>
      <div
        className={styles.card}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="vp-offline-title"
      >
        <span className={styles.icon}>
          <Icon name="wifiOff" />
        </span>
        <h2 id="vp-offline-title" className={styles.title}>
          Can&apos;t reach the server
        </h2>
        <p className={styles.body}>Check the shop internet. This bill is kept on the screen.</p>
        <p className={styles.status} aria-live="polite">
          {blocking.probing
            ? 'Trying again…'
            : `Last tried ${formatTime(new Date(blocking.since))}`}
        </p>
        <PillButton
          className={styles.button}
          hint="Enter"
          onClick={() => {
            connectivity.tryNow();
          }}
        >
          Try again
        </PillButton>
      </div>
    </div>
  );
}
