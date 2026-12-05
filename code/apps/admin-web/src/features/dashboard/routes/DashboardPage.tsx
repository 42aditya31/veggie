import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useId } from 'react';
import { Link } from 'react-router';

import { isApiError } from '@/shared/api';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui';

import { useAttentionQuery } from '../api/attention';
import styles from '../components/Dashboard.module.css';
import { attentionRow } from '../model/attention';

/**
 * `/dashboard` (03 C.5). Ruling: only "Needs attention" (#5) is offered by the backend today; the
 * sales cards, top products, sales by hour and money flow (#4, #6–#8) have no contract yet, so the
 * page shows this card alone until they land.
 */
export default function DashboardPage(): ReactElement {
  return (
    <div className={styles.page}>
      <AttentionCard />
    </div>
  );
}

function AttentionCard(): ReactElement {
  const titleId = useId();
  const query = useAttentionQuery();
  const items = query.data?.items;

  let body: ReactElement;
  if (query.isError && !query.data) {
    body = (
      <ErrorState
        onRetry={() => void query.refetch()}
        requestId={isApiError(query.error) ? query.error.requestId : null}
      />
    );
  } else if (items === undefined) {
    body = <Skeleton width="100%" height={180} />;
  } else if (items.length === 0) {
    body = <EmptyState compact title="Nothing needs attention right now." />;
  } else {
    body = (
      <>
        {items.map((item) => {
          const row = attentionRow(item);
          return (
            <Link key={item.kind} to={row.href} className={styles.row}>
              <span className={`${styles.icon} ${styles[row.tone] ?? ''}`} aria-hidden="true">
                <Icon name={row.icon} />
              </span>
              <span className={styles.text}>
                <span className={styles.rowTitle}>{row.title}</span>
                <span className={styles.rowSub}>{row.sub}</span>
              </span>
              <span className={styles.chevron} aria-hidden="true">
                <Icon name="chevronRight" />
              </span>
            </Link>
          );
        })}
      </>
    );
  }

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          Needs attention
        </h2>
        {items === undefined ? null : (
          <span className={styles.count}>
            {items.length} {items.length === 1 ? 'item' : 'items'}
          </span>
        )}
      </div>
      {body}
    </section>
  );
}
