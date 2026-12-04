import { type ReactElement, type ReactNode } from 'react';

import styles from './StickySaveBar.module.css';

/** Floating bar at the bottom of a page with unsaved changes (03 B.14). */
export function StickySaveBar({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}): ReactElement {
  return (
    <div role="region" aria-label={label} className={styles.bar}>
      {children}
    </div>
  );
}
