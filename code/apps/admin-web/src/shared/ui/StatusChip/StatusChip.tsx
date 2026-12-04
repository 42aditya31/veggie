import { type ReactElement, type ReactNode } from 'react';

import styles from './StatusChip.module.css';

export type StatusTone = 'success' | 'amber' | 'danger' | 'neutral' | 'info';

/** Small status pill (03 B.14 StatusChip). */
export function StatusChip({
  tone,
  children,
}: {
  tone: StatusTone;
  children: ReactNode;
}): ReactElement {
  return <span className={`${styles.chip} ${styles[tone] ?? ''}`}>{children}</span>;
}
