import type { DashboardRange } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useMeQuery } from '@/features/auth';
import { isApiError } from '@/shared/api';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import { useNow } from '@/shared/lib/use-now';
import { ChipGroup, ErrorState, Skeleton } from '@/shared/ui';

import { useSummaryQuery } from '../api/attention';
import { AttentionCard } from '../components/AttentionCard';
import styles from '../components/Dashboard.module.css';
import {
  ExpensesCard,
  KpiRow,
  MoneyFlowCard,
  PaymentSplitCard,
  QuickActions,
  SalesByHourCard,
  Strip,
  TopProductsCard,
} from '../components/Sections';
import { greeting, rangeLabel } from '../model/dashboard-view';

const ANNOUNCE_EVERY_MS = 30_000;

/** `/dashboard?range=` (03 C.5): each card owns its query, error and skeleton. */
export default function DashboardPage(): ReactElement | null {
  const me = useMeQuery().data;
  const [params, setParams] = useSearchParams();
  const raw = params.get('range');
  const range: DashboardRange = raw === 'last_7_days' || raw === 'this_month' ? raw : 'today';
  const today = useBusinessDate();
  const now = useNow();
  const summary = useSummaryQuery(range);
  const s = summary.data;

  // "Sales today ₹X" read out at most once per 30 s while the range is Today [Decision].
  const [announce, setAnnounce] = useState('');
  const lastAnnounced = useRef(0);
  const sales = range === 'today' ? s?.sales.valuePaise : undefined;
  useEffect(() => {
    if (sales === undefined) return;
    const t = Date.now();
    if (t - lastAnnounced.current < ANNOUNCE_EVERY_MS) return;
    lastAnnounced.current = t;
    setAnnounce(`Sales today ${formatInr(sales)}`);
  }, [sales]);

  if (me === undefined) return null;
  const firstName = me.user.name.split(' ')[0] ?? me.user.name;
  const dimmed = summary.isPlaceholderData;

  let summaryBlocks: ReactElement;
  if (summary.isError && s === undefined) {
    summaryBlocks = (
      <ErrorState
        onRetry={() => void summary.refetch()}
        requestId={isApiError(summary.error) ? summary.error.requestId : null}
      />
    );
  } else if (s === undefined) {
    summaryBlocks = <Skeleton width="100%" height={260} />;
  } else {
    summaryBlocks = (
      <>
        <QuickActions s={s} />
        <KpiRow s={s} dimmed={dimmed} />
        <Strip s={s} dimmed={dimmed} />
      </>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <div className={styles.greeting}>
          <h2 className={styles.hello}>{greeting(firstName, now)}</h2>
          {s === undefined ? null : <span className={styles.rangeText}>{rangeLabel(s)}</span>}
        </div>
        <ChipGroup<DashboardRange>
          label="Period"
          value={range}
          onChange={(value) => {
            setParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                if (value === 'today') next.delete('range');
                else next.set('range', value);
                return next;
              },
              { replace: true },
            );
          }}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'last_7_days', label: 'Last 7 days' },
            { value: 'this_month', label: 'This month' },
          ]}
        />
      </div>
      {summaryBlocks}
      <div className={styles.twoCol}>
        <MoneyFlowCard range={range} today={today} />
        {s === undefined ? (
          <Skeleton width="100%" height={320} />
        ) : (
          <div className={styles.stack}>
            <PaymentSplitCard s={s} />
            <ExpensesCard s={s} />
          </div>
        )}
      </div>
      <div className={styles.twoCol}>
        <AttentionCard />
        <TopProductsCard today={today} />
      </div>
      <SalesByHourCard today={today} now={now} />
      <span className="vp-visually-hidden" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}
