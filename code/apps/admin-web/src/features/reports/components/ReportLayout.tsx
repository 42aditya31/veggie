import { Icon } from '@vp/ui-tokens/icons';
import type { ReactElement, ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import { isApiError } from '@/shared/api';
import { ChipGroup, ErrorState, LockedValue, Skeleton, StatCard, type StatTone } from '@/shared/ui';

import type { Range } from '../model/report-view';
import styles from './Reports.module.css';

/** `?range=` → Range; "Last 7 days" by default (03 C.12). */
export function useRange(): [Range, (range: Range) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('range');
  const range: Range = raw === 'today' || raw === 'month' ? raw : '7d';
  return [
    range,
    (next) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next === '7d') p.delete('range');
          else p.set('range', next);
          return p;
        },
        { replace: true },
      );
    },
  ];
}

export interface KpiCard {
  label: string;
  value: string;
  sub: string | null;
  tone: StatTone;
  locked?: boolean;
}

/** The shared report view (03 C.12): back, title, range chips, KPIs, chart card, table. */
export function ReportLayout({
  title,
  range,
  onRange,
  query,
  kpis,
  chartTitle,
  legend,
  chart,
  table,
}: {
  title: string;
  range: Range;
  onRange: (range: Range) => void;
  query: { isError: boolean; hasData: boolean; error: unknown; refetch: () => void };
  kpis: readonly KpiCard[] | null;
  chartTitle: string;
  legend: readonly { name: string; color: string }[];
  chart: ReactNode;
  table: ReactNode;
}): ReactElement {
  let body: ReactNode;
  if (query.isError && !query.hasData) {
    body = (
      <ErrorState
        onRetry={query.refetch}
        requestId={isApiError(query.error) ? query.error.requestId : null}
      />
    );
  } else if (kpis === null) {
    body = <Skeleton width="100%" height={480} />;
  } else {
    body = (
      <>
        <div className={styles.kpis}>
          {kpis.map((k) => (
            <StatCard
              key={k.label}
              label={k.label}
              value={k.locked === true ? <LockedValue /> : k.value}
              sub={k.sub ?? ''}
              tone={k.tone}
            />
          ))}
        </div>
        <section className={styles.chartCard} aria-labelledby="report-chart-title">
          <div className={styles.chartHead}>
            <h2 id="report-chart-title" className={styles.chartTitle}>
              {chartTitle}
            </h2>
            <span className={styles.legend}>
              {legend.map((l) => (
                <span key={l.name} className={styles.legendItem}>
                  <span className={styles.swatch} style={{ background: l.color }} />
                  {l.name}
                </span>
              ))}
            </span>
          </div>
          {chart}
        </section>
        {table}
      </>
    );
  }
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <Link to="/reports" className={styles.back}>
          <Icon name="arrowLeft" />
          Reports
        </Link>
        <h2 className={styles.title}>{title}</h2>
        <span className={styles.spacer} />
        <ChipGroup<Range>
          label="Period"
          value={range}
          onChange={onRange}
          options={[
            { value: 'today', label: 'Today' },
            { value: '7d', label: 'Last 7 days' },
            { value: 'month', label: 'This month' },
          ]}
        />
      </div>
      {body}
    </div>
  );
}

/** The locked chart for a role whose figures the server left out (AB-OQ-12). */
export function LockedChart(): ReactElement {
  return (
    <div className={styles.locked}>
      <LockedValue />
    </div>
  );
}
