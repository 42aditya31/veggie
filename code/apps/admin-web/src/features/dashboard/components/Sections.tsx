import type { DashboardRange, DashboardSummaryResponse } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { chart, colors } from '@vp/ui-tokens';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, type ReactNode, useId } from 'react';
import { Link } from 'react-router';

import { isApiError } from '@/shared/api';
import { formatQty } from '@/shared/lib/format';
import { ErrorState, Skeleton } from '@/shared/ui';

import { useMoneyFlowQuery, useSalesByHourQuery, useTopProductsQuery } from '../api/attention';
import {
  flowColumns,
  hourLabel,
  hourValueLabel,
  kpiCards,
  quickActions,
  splitLegend,
  stripTiles,
} from '../model/dashboard-view';
import styles from './Dashboard.module.css';

const DOT: Record<string, string | undefined> = {
  primary: styles.dotPrimary,
  accent: styles.dotAccent,
  leaf: styles.dotLeaf,
  danger: styles.dotDanger,
  sky: styles.dotSky,
};

/** CSS Modules here expose camelCase names only (vite `localsConvention: 'camelCaseOnly'`). */
const TILE: Record<string, string | undefined> = {
  amber: styles.tileAmber,
  danger: styles.tileDanger,
  success: styles.tileSuccess,
};

const TONE: Record<string, string | undefined> = {
  leaf: styles.toneLeaf,
  amber: styles.toneAmber,
  info: styles.toneInfo,
  neutral: styles.toneNeutral,
};

/** A card with a title, its own loading and error state (a failing card never blanks the page). */
function Card({
  title,
  aside,
  className,
  query,
  children,
}: {
  title: string;
  aside?: ReactNode;
  className?: string | undefined;
  query: { isError: boolean; hasData: boolean; error: unknown; refetch: () => void };
  children: ReactNode;
}): ReactElement {
  const id = useId();
  let body: ReactNode = children;
  if (query.isError && !query.hasData) {
    body = (
      <ErrorState
        onRetry={query.refetch}
        requestId={isApiError(query.error) ? query.error.requestId : null}
      />
    );
  } else if (!query.hasData) {
    body = <Skeleton width="100%" height={160} />;
  }
  return (
    <section className={className ?? styles.chartCard} aria-labelledby={id}>
      <div className={styles.head}>
        <h2 id={id} className={styles.title}>
          {title}
        </h2>
        {aside}
      </div>
      {body}
    </section>
  );
}

export function QuickActions({ s }: { s: DashboardSummaryResponse }): ReactElement {
  return (
    <nav aria-label="Quick actions" className={styles.quick}>
      {quickActions(s.quickActions).map((q) => (
        <Link key={q.title} to={q.href} className={styles.quickCard}>
          <span className={`${styles.quickIcon} ${TONE[q.tone] ?? ''}`} aria-hidden="true">
            <Icon name={q.icon} />
          </span>
          <span className={styles.text}>
            <span className={styles.rowTitle}>{q.title}</span>
            <span className={styles.rowSub}>{q.sub}</span>
          </span>
          <span className={styles.chevron} aria-hidden="true">
            <Icon name="chevronRight" />
          </span>
        </Link>
      ))}
    </nav>
  );
}

export function KpiRow({
  s,
  dimmed,
}: {
  s: DashboardSummaryResponse;
  dimmed: boolean;
}): ReactElement {
  return (
    <section aria-label="Key figures" className={`${styles.kpis} ${dimmed ? styles.dimmed : ''}`}>
      {kpiCards(s).map((k) => (
        <div key={k.label} className={styles.kpi}>
          <span className={styles.kpiLabel}>
            <span className={`${styles.dot} ${DOT[k.dot] ?? ''}`} aria-hidden="true" />
            {k.label}
          </span>
          <span
            className={
              k.tone === 'danger' ? `${styles.kpiValue} ${styles.kpiDanger}` : styles.kpiValue
            }
          >
            {k.value}
          </span>
          <span className={styles.kpiFoot}>
            {k.delta === null ? (
              <span />
            ) : (
              <span className={k.delta.good ? styles.pillGood : styles.pillBad}>
                {k.delta.text}
              </span>
            )}
            <span className={styles.kpiSub}>{k.sub}</span>
          </span>
        </div>
      ))}
    </section>
  );
}

export function Strip({
  s,
  dimmed,
}: {
  s: DashboardSummaryResponse;
  dimmed: boolean;
}): ReactElement {
  return (
    <nav
      aria-label="Today at a glance"
      className={`${styles.strip} ${dimmed ? styles.dimmed : ''}`}
    >
      {stripTiles(s.strip).map((t) => (
        <Link key={t.label} to={t.href} className={styles.tile}>
          <span className={styles.tileLabel}>{t.label}</span>
          <span className={`${styles.tileValue} ${TILE[t.tone] ?? ''}`}>{t.value}</span>
        </Link>
      ))}
    </nav>
  );
}

const BAR_HEIGHT = 170;

export function MoneyFlowCard({
  range,
  today,
}: {
  range: DashboardRange;
  today: string;
}): ReactElement {
  const flow = useMoneyFlowQuery(range);
  const d = flow.data;
  const cols = d === undefined ? [] : flowColumns(d.days, today, range);
  const max = Math.max(1, ...cols.flatMap((c) => [c.salesPaise, c.expensesPaise]));
  const left = d?.totals.leftOverPaise ?? 0;
  return (
    <Card
      title="Money in vs money out"
      aside={
        <span className={styles.legend}>
          <span className={styles.legendItem}>
            <span className={styles.swatch} style={{ background: colors.primary }} />
            Sales
          </span>
          <span className={styles.legendItem}>
            <span className={styles.swatch} style={{ background: colors.accent }} />
            Expenses paid
          </span>
        </span>
      }
      query={{
        isError: flow.isError,
        hasData: d !== undefined,
        error: flow.error,
        refetch: () => void flow.refetch(),
      }}
    >
      {d === undefined ? null : (
        <>
          <div
            role="img"
            aria-label={`Money in vs money out: in ${formatInr(d.totals.moneyInPaise)}, out ${formatInr(d.totals.moneyOutPaise)}`}
            className={styles.flowBars}
          >
            {cols.map((c, i) => (
              <div key={c.key} title={c.tip} className={styles.flowDay} aria-hidden="true">
                <div
                  className={styles.flowBar}
                  style={{
                    height: `${String(Math.round((c.salesPaise / max) * BAR_HEIGHT))}px`,
                    background: c.inRange ? colors.primary : chart.muted,
                    animationDelay: `${String(i * 30)}ms`,
                  }}
                />
                <div
                  className={styles.flowBar}
                  style={{
                    height: `${String(Math.round((c.expensesPaise / max) * BAR_HEIGHT))}px`,
                    background: colors.accent,
                    animationDelay: `${String(i * 30)}ms`,
                  }}
                />
              </div>
            ))}
          </div>
          <div className={styles.flowLabels} aria-hidden="true">
            {cols.map((c) => (
              <span key={c.key} className={styles.flowLabel}>
                {c.label}
              </span>
            ))}
          </div>
          <div className={styles.boxes}>
            <div className={styles.box}>
              <span className={styles.boxLabel}>Money in</span>
              <span className={styles.boxValue}>{formatInr(d.totals.moneyInPaise)}</span>
            </div>
            <div className={styles.box}>
              <span className={styles.boxLabel}>Money out</span>
              <span className={`${styles.boxValue} ${styles.tileAmber}`}>
                {formatInr(d.totals.moneyOutPaise)}
              </span>
            </div>
            <div className={styles.box}>
              <span className={styles.boxLabel}>Left over</span>
              <span
                className={left < 0 ? `${styles.boxValue} ${styles.tileDanger}` : styles.boxValue}
              >
                {left < 0 ? `− ${formatInr(-left)}` : formatInr(left)}
              </span>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

const SPLIT_COLOURS = { Cash: chart.cash, UPI: chart.upi, Udhaar: chart.udhaar } as const;
const R = 52;
const CIRC = 2 * Math.PI * R;

export function PaymentSplitCard({ s }: { s: DashboardSummaryResponse }): ReactElement {
  const rows = splitLegend(s.paymentSplit);
  const total = s.paymentSplit.collectedPaise;
  let offset = 0;
  return (
    <Card
      title="Payment split"
      className={styles.split}
      query={{ isError: false, hasData: true, error: null, refetch: () => undefined }}
    >
      <div className={styles.donut}>
        <svg
          viewBox="0 0 140 140"
          width="140"
          height="140"
          role="img"
          aria-label={`Payment split: ${rows.map((r) => `${r.name} ${r.pct}`).join(', ')}`}
        >
          <circle cx="70" cy="70" r={R} fill="none" stroke={colors.surface2} strokeWidth="18" />
          {total === 0
            ? null
            : rows.map((r) => {
                const len = (r.paise / total) * CIRC;
                const gap = len > 2 ? 2 : 0;
                const el = (
                  <circle
                    key={r.name}
                    cx="70"
                    cy="70"
                    r={R}
                    fill="none"
                    stroke={SPLIT_COLOURS[r.name]}
                    strokeWidth="18"
                    strokeDasharray={`${String(Math.max(0, len - gap))} ${String(CIRC)}`}
                    strokeDashoffset={String(-offset)}
                    transform="rotate(-90 70 70)"
                  />
                );
                offset += len;
                return el;
              })}
        </svg>
        <span className={styles.donutCentre}>
          <span className={styles.donutLabel}>Collected</span>
          <span className={styles.donutValue}>{formatInr(total)}</span>
        </span>
      </div>
      <div className={styles.splitRows}>
        {rows.map((r) => (
          <div key={r.name} className={styles.splitRow}>
            <span className={styles.splitDot} style={{ background: SPLIT_COLOURS[r.name] }} />
            <span className={styles.splitName}>{r.name}</span>
            <span className={styles.splitValue}>{r.value}</span>
            <span className={styles.splitPct}>{r.pct}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function ExpensesCard({ s }: { s: DashboardSummaryResponse }): ReactElement {
  const cats = s.expensesByCategory;
  const top = Math.max(1, ...cats.map((c) => c.paidPaise));
  return (
    <Card
      title="Where the money went"
      aside={
        <Link to="/expenses?tab=list" className={styles.smallLink}>
          All expenses
        </Link>
      }
      query={{ isError: false, hasData: true, error: null, refetch: () => undefined }}
    >
      {cats.length === 0 ? (
        <span className={styles.note}>No expenses paid in this period.</span>
      ) : (
        cats.map((c) => (
          <div key={c.categoryId} className={styles.catRow}>
            <span className={styles.catLine}>
              <span className={styles.swatch} style={{ background: c.color }} />
              <span className={styles.catName}>{c.name}</span>
              <span className={styles.catValue}>{formatInr(c.paidPaise)}</span>
              <span className={styles.catPct}>{c.sharePct}%</span>
            </span>
            <span className={styles.catTrack}>
              <span
                className={styles.catFill}
                style={{
                  width: `${String(Math.round((c.paidPaise / top) * 100))}%`,
                  background: c.color,
                }}
              />
            </span>
          </div>
        ))
      )}
    </Card>
  );
}

export function TopProductsCard({ today }: { today: string }): ReactElement {
  const top = useTopProductsQuery(today);
  const items = top.data?.items ?? [];
  return (
    <Card
      title="Top products today"
      className={styles.card}
      query={{
        isError: top.isError,
        hasData: top.data !== undefined,
        error: top.error,
        refetch: () => void top.refetch(),
      }}
    >
      {items.length === 0 ? (
        <span className={styles.note}>No sales yet today.</span>
      ) : (
        items.map((p) => (
          <div key={p.productId} className={styles.topRow}>
            <span className={styles.rank}>{p.rank}</span>
            <span>{p.name}</span>
            <span className={styles.qty}>{formatQty(p.qtyMilli, p.unit)}</span>
            <span className={styles.topAmount}>{formatInr(p.amountPaise)}</span>
          </div>
        ))
      )}
    </Card>
  );
}

export function SalesByHourCard({ today, now }: { today: string; now: Date }): ReactElement {
  const hours = useSalesByHourQuery(today);
  const slots = hours.data?.slots ?? [];
  const max = Math.max(1, ...slots.map((s) => s.salesPaise));
  const nowHour = new Date(now.getTime() + 330 * 60_000).getUTCHours();
  return (
    <Card
      title="Sales by hour · today"
      query={{
        isError: hours.isError,
        hasData: hours.data !== undefined,
        error: hours.error,
        refetch: () => void hours.refetch(),
      }}
    >
      <div
        role="img"
        aria-label={`Sales by hour today, total ${formatInr(slots.reduce((t, s) => t + s.salesPaise, 0))}`}
        className={styles.hours}
      >
        {slots.map((s, i) => (
          <div key={s.hour} className={styles.hour} aria-hidden="true">
            <span className={styles.hourValue}>{hourValueLabel(s.salesPaise)}</span>
            <div
              className={styles.hourBar}
              title={`${hourLabel(s.hour)}: ${formatInr(s.salesPaise)}`}
              style={{
                height: `${String(Math.max(2, Math.round((s.salesPaise / max) * 140)))}px`,
                background:
                  s.salesPaise === 0
                    ? colors.surface3
                    : s.hour === nowHour
                      ? colors.accent
                      : colors.primary,
                animationDelay: `${String(i * 30)}ms`,
              }}
            />
          </div>
        ))}
      </div>
      <div className={styles.hourLabels} aria-hidden="true">
        {slots.map((s) => (
          <span key={s.hour} className={styles.flowLabel}>
            {hourLabel(s.hour)}
          </span>
        ))}
      </div>
    </Card>
  );
}
