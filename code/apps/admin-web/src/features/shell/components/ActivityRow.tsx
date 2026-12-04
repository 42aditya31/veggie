import type { ActivityType } from '@vp/admin-contracts';
import { Icon, type IconName } from '@vp/ui-tokens/icons';
import type { ReactElement } from 'react';

import { formatAgo } from '@/shared/lib/format';

import styles from './Bell.module.css';

/** Icon by activity type (03 B.6, Admin v3 `evIc`). */
const ICONS: Record<ActivityType, IconName> = {
  sale: 'receipt',
  price: 'tag',
  expense: 'ledger',
  staff: 'wallet',
  pos: 'monitor',
  edit: 'info',
  stock: 'info',
};

interface ActivityRowProps {
  activityType: ActivityType;
  /** Server-composed sentence, shown verbatim (03 E.1; the Manager's carries "₹ ••••"). */
  text: string;
  at: string;
  now: Date;
}

export function ActivityRow({ activityType, text, at, now }: ActivityRowProps): ReactElement {
  const icon = ICONS[activityType];
  return (
    <li className={styles.row}>
      <span className={styles.rowIcon} data-icon={icon}>
        <Icon name={icon} />
      </span>
      <span className={styles.rowText}>{text}</span>
      <time className={styles.rowTime} dateTime={at}>
        {formatAgo(at, now)}
      </time>
    </li>
  );
}
