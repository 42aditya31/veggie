import type { ActivityType } from '@vp/admin-contracts';
import { Icon, type IconName } from '@vp/ui-tokens/icons';
import type { ReactElement } from 'react';

import { useActivityQuery } from '@/features/shell';
import { useSseStatus } from '@/shared/api';
import { formatAgo } from '@/shared/lib/format';
import { Skeleton } from '@/shared/ui';

import styles from './Terminals.module.css';

const ICONS: Partial<Record<ActivityType, IconName>> = {
  sale: 'receipt',
  edit: 'refresh',
  pos: 'monitor',
};

/** "Live counter activity" (03 C.15): the newest 8 sale, edit and POS events (#90). */
export function LiveActivity({ now }: { now: Date }): ReactElement {
  const live = useSseStatus() === 'live';
  const feed = useActivityQuery({ types: 'sale,edit,pos', limit: 8 });
  const items = feed.data?.items ?? [];
  return (
    <section className={styles.feed} aria-label="Live counter activity">
      <div className={styles.feedHead}>
        <span className={styles.feedTitle}>Live counter activity</span>
        <span className={live ? styles.live : styles.reconnecting}>
          <span className={styles.dot} aria-hidden="true" />
          {live ? 'Live' : 'Reconnecting…'}
        </span>
      </div>
      {feed.data === undefined ? (
        <div className={styles.feedEmpty}>
          <Skeleton width="100%" height={40} />
        </div>
      ) : items.length === 0 ? (
        <div className={styles.feedEmpty}>
          Bills, edits and sign-ins from every counter appear here as they happen.
        </div>
      ) : (
        items.map((e) => (
          <div key={e.seq} className={styles.feedRow}>
            <span className={styles.feedIcon} aria-hidden="true">
              <Icon name={ICONS[e.activityType] ?? 'info'} />
            </span>
            <span className={styles.feedText}>{e.text}</span>
            <span className={styles.feedAgo}>{formatAgo(e.at, now)}</span>
          </div>
        ))
      )}
    </section>
  );
}
