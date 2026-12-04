import { Icon, type IconName } from '@vp/ui-tokens/icons';
import { type ReactElement, type ReactNode } from 'react';

import styles from './Notice.module.css';

export type NoticeTone = 'info' | 'amber' | 'danger' | 'neutral';

const ICON: Record<NoticeTone, IconName> = {
  info: 'info',
  amber: 'alert',
  danger: 'xCircle',
  neutral: 'info',
};

/** Inline message box (03 C.3): status for info/amber/neutral, alert for danger. */
export function Notice({
  tone,
  children,
}: {
  tone: NoticeTone;
  children: ReactNode;
}): ReactElement {
  return (
    <div
      className={`${styles.notice} ${styles[tone]}`}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      <span className={styles.icon}>
        <Icon name={ICON[tone]} />
      </span>
      <span className={styles.text}>{children}</span>
    </div>
  );
}
