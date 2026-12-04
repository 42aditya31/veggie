import type { ActivityResponse } from '@vp/admin-contracts';
import { type ReactElement, useId } from 'react';

import { useNow } from '@/shared/lib/use-now';
import { Button, Spinner } from '@/shared/ui';

import { ActivityRow } from './ActivityRow';
import styles from './Bell.module.css';

interface ActivityPanelProps {
  id: string;
  items: ActivityResponse['items'] | undefined;
  failed: boolean;
  onRetry: () => void;
  panelRef: React.RefObject<HTMLElement | null>;
}

/** The bell's dropdown (03 B.6): title "Activity", the 12 newest rows, or the empty line. */
export function ActivityPanel({
  id,
  items,
  failed,
  onRetry,
  panelRef,
}: ActivityPanelProps): ReactElement {
  const titleId = useId();
  const now = useNow();
  let body: ReactElement;
  if (items === undefined && failed) {
    body = (
      <div className={styles.state}>
        <p>Couldn&apos;t load this.</p>
        <Button variant="secondary" size={32} onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  } else if (items === undefined) {
    body = (
      <div className={styles.state} role="status" aria-label="Loading">
        <Spinner />
      </div>
    );
  } else if (items.length === 0) {
    body = <p className={styles.state}>No activity yet today.</p>;
  } else {
    body = (
      <ul className={styles.list}>
        {items.map((item) => (
          <ActivityRow
            key={item.seq}
            activityType={item.activityType}
            text={item.text}
            at={item.at}
            now={now}
          />
        ))}
      </ul>
    );
  }
  return (
    <section ref={panelRef} id={id} className={`${styles.panel} vp-thin`} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        Activity
      </h2>
      {body}
    </section>
  );
}
