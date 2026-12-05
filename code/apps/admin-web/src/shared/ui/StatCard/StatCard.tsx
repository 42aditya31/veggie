import { type ReactElement, type ReactNode, useId } from 'react';

import styles from './StatCard.module.css';

export type StatTone = 'default' | 'amber' | 'danger' | 'success';

interface StatCardProps {
  label: string;
  value: ReactNode;
  sub: ReactNode;
  tone?: StatTone;
}

/** KPI card (03 B.14 StatCard, page variant `700 28px`): overline, value, sub caption. */
export function StatCard({ label, value, sub, tone = 'default' }: StatCardProps): ReactElement {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className={styles.card}>
      <span id={labelId} className={styles.label}>
        {label}
      </span>
      <span className={`${styles.value} ${styles[tone] ?? ''}`}>{value}</span>
      <span className={styles.sub}>{sub}</span>
    </div>
  );
}
