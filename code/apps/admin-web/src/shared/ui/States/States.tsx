import { Icon } from '@vp/ui-tokens/icons';
import { type CSSProperties, type ReactElement } from 'react';

import { Button } from '../Button/Button';
import styles from './States.module.css';

/** "Nothing here" (03 B.14). The compact variant is one line of text inside a table body. */
export function EmptyState({ title, compact }: { title: string; compact?: boolean }): ReactElement {
  return <p className={compact === true ? styles.compact : styles.empty}>{title}</p>;
}

/** A view whose query failed (03 B.11 [Decision copy]). */
export function ErrorState({
  onRetry,
  requestId,
}: {
  onRetry: () => void;
  requestId?: string | null;
}): ReactElement {
  return (
    <div className={styles.error} role="alert">
      <Icon name="alert" className={styles.errorIcon} />
      <p className={styles.errorText}>Couldn&apos;t load this.</p>
      <Button variant="secondary" size={32} onClick={onRetry}>
        Try again
      </Button>
      {requestId ? <p className={styles.ref}>Ref {requestId.slice(0, 8)}</p> : null}
    </div>
  );
}

/** A value the role may not see (03 B.7 ‡): lock icon, `aria-label="Hidden"`. */
export function LockedValue(): ReactElement {
  return <Icon name="lock" title="Hidden" className={styles.lock} />;
}

/** Loading placeholder block (03 B.14); static under reduced motion. */
export function Skeleton({
  width,
  height,
}: {
  width: CSSProperties['width'];
  height: number;
}): ReactElement {
  return <span className={styles.skeleton} style={{ width, height }} aria-hidden="true" />;
}
