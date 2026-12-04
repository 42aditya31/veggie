import type { AdvancesResponse, RunningAdvancesResponse } from '@vp/admin-contracts';
import { formatDate, formatInr, formatPayMonth } from '@vp/domain';
import { type ReactElement, useEffect, useId, useRef } from 'react';

import { isApiError } from '@/shared/api';
import { Avatar, ErrorState, Notice, Skeleton, StatCard } from '@/shared/ui';

import { useSetEmi } from '../api/mutations';
import { useAdvanceHistoryQuery, useRunningAdvancesQuery } from '../api/queries';
import { MODE_LABEL, monthsLeftText, nextDeductionText } from '../model/texts';
import styles from './Expenses.module.css';

type Running = RunningAdvancesResponse['items'][number];
/** EMI steps by ₹500 (03 C.14 [Confirmed]). */
const STEP_PAISE = 50_000;

/** Staff advances tab (03 C.14, #52 + #51 + #47). */
export function AdvancesTab({
  today,
  canChangeEmi,
  onOpenEmployee,
}: {
  today: string;
  canChangeEmi: boolean;
  onOpenEmployee: (code: string) => void;
}): ReactElement {
  const running = useRunningAdvancesQuery(true);
  const data = running.data;
  const payMonth = data?.payPeriod?.month ?? null;

  return (
    <div className={styles.column}>
      {running.isRefetchError ? (
        <Notice tone="amber">Showing saved data. Couldn&apos;t refresh.</Notice>
      ) : null}
      {data === undefined && running.isError ? null : data === undefined ? (
        <div className={styles.kpis} aria-hidden="true" data-testid="kpi-skeleton">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} width="100%" height={104} />
          ))}
        </div>
      ) : (
        <div className={styles.kpis}>
          <StatCard
            label="Outstanding"
            value={formatInr(data.kpis.outstandingPaise)}
            sub=""
            tone="amber"
          />
          <StatCard
            label={`Recovery in ${payMonth === null ? '' : formatPayMonth(payMonth)} salary`}
            value={formatInr(data.kpis.recoveryThisPeriodPaise)}
            sub=""
          />
          <StatCard
            label="Staff with an advance"
            value={String(data.kpis.staffWithAdvance)}
            sub=""
          />
          <StatCard
            label={`Advances given in ${today.slice(0, 4)}`}
            value={formatInr(data.kpis.givenThisYearPaise)}
            sub=""
          />
        </div>
      )}
      <RunningTable
        items={data?.items}
        error={running.isError && data === undefined ? running.error : null}
        onRetry={() => void running.refetch()}
        payMonth={payMonth}
        canChangeEmi={canChangeEmi}
        onOpenEmployee={onOpenEmployee}
      />
      <HistoryTable />
    </div>
  );
}

function RunningTable({
  items,
  error,
  onRetry,
  payMonth,
  canChangeEmi,
  onOpenEmployee,
}: {
  items: readonly Running[] | undefined;
  error: unknown;
  onRetry: () => void;
  payMonth: string | null;
  canChangeEmi: boolean;
  onOpenEmployee: (code: string) => void;
}): ReactElement {
  const titleId = useId();
  let body: ReactElement;
  if (error !== null) {
    body = <ErrorState onRetry={onRetry} requestId={isApiError(error) ? error.requestId : null} />;
  } else if (items === undefined) {
    body = (
      <div className={styles.skeletonRow} aria-hidden="true">
        <Skeleton width="50%" height={16} />
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <p className={`${styles.empty} ${styles.skeletonRow}`}>
        No advances running. Everyone is fully recovered.
      </p>
    );
  } else {
    body = (
      <>
        {items.map((item) => (
          <div key={item.employee.code} role="row" className={`${styles.row} ${styles.running}`}>
            <span role="cell">
              <button
                type="button"
                className={styles.person}
                onClick={() => {
                  onOpenEmployee(item.employee.code);
                }}
              >
                <Avatar name={item.employee.name} />
                <span className={styles.stack}>
                  <span className={styles.strong}>{item.employee.name}</span>
                  <span className={styles.code}>{item.employee.code}</span>
                </span>
              </button>
            </span>
            <span role="cell">{formatInr(item.givenPaise)}</span>
            <span role="cell" className={styles.success}>
              {formatInr(item.recoveredPaise)}
            </span>
            <span role="cell" className={`${styles.amber} ${styles.strong}`}>
              {formatInr(item.balancePaise)}
            </span>
            <span role="cell">
              <EmiCell item={item} canChange={canChangeEmi} />
            </span>
            <span role="cell">{nextDeductionText(item.nextDeduction, payMonth)}</span>
          </div>
        ))}
      </>
    );
  }
  return (
    <section className={styles.tableCard} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.tableTitle}>
        Running advances · recovered from salary
      </h2>
      <div role="table" aria-labelledby={titleId} className={styles.table}>
        <div role="row" className={`${styles.headRow} ${styles.running}`}>
          <span role="columnheader">Employee</span>
          <span role="columnheader">Given</span>
          <span role="columnheader">Recovered</span>
          <span role="columnheader">Balance</span>
          <span role="columnheader">Monthly deduction</span>
          <span role="columnheader">Next deduction</span>
        </div>
        {body}
      </div>
    </section>
  );
}

/** "Monthly deduction" with the Owner's −/+ ₹500 steppers, clamped 0…balance (03 C.14). */
function EmiCell({ item, canChange }: { item: Running; canChange: boolean }): ReactElement {
  const setEmi = useSetEmi();
  const value = item.emiPaise > 0 ? formatInr(item.emiPaise) : 'Not set';
  const step = (delta: number) => {
    if (setEmi.isPending) return;
    const next = Math.min(item.balancePaise, Math.max(0, item.emiPaise + delta));
    if (next === item.emiPaise) return;
    setEmi.mutate({ code: item.employee.code, advanceEmiPaise: next });
  };
  return (
    <span className={styles.stack}>
      <span className={styles.stepper}>
        {canChange ? (
          <button
            type="button"
            className={styles.stepButton}
            aria-label="Less"
            disabled={setEmi.isPending || item.emiPaise <= 0}
            onClick={() => {
              step(-STEP_PAISE);
            }}
          >
            −
          </button>
        ) : null}
        <span className={styles.strong} aria-busy={setEmi.isPending || undefined}>
          {value}
        </span>
        {canChange ? (
          <button
            type="button"
            className={styles.stepButton}
            aria-label="More"
            disabled={setEmi.isPending || item.emiPaise >= item.balancePaise}
            onClick={() => {
              step(STEP_PAISE);
            }}
          >
            +
          </button>
        ) : null}
      </span>
      <span className={styles.listSub}>
        {monthsLeftText(item.emiPaise > 0 ? item.monthsLeft : null)}
      </span>
    </span>
  );
}

type HistoryRow = AdvancesResponse['items'][number];

function HistoryTable(): ReactElement {
  const titleId = useId();
  const history = useAdvanceHistoryQuery(true);
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = history;

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasNextPage || isFetchNextPageError) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const rows: HistoryRow[] = history.data?.pages.flatMap((p) => p.items) ?? [];
  let body: ReactElement;
  if (history.isError && !history.data) {
    body = (
      <ErrorState
        onRetry={() => void history.refetch()}
        requestId={isApiError(history.error) ? history.error.requestId : null}
      />
    );
  } else if (!history.data) {
    body = (
      <div className={styles.skeletonRow} aria-hidden="true">
        <Skeleton width="50%" height={16} />
      </div>
    );
  } else if (rows.length === 0) {
    body = <p className={`${styles.empty} ${styles.skeletonRow}`}>No advances paid yet.</p>;
  } else {
    body = (
      <>
        {rows.map((row) => (
          <div key={row.code} role="row" className={`${styles.row} ${styles.history}`}>
            <span role="cell" className={styles.code}>
              {row.code}
            </span>
            <span role="cell">{row.employee.name}</span>
            <span role="cell">{formatInr(row.amountPaise)}</span>
            <span role="cell">{row.reason}</span>
            <span role="cell">{formatDate(row.paidOn)}</span>
            <span role="cell">
              {row.recoveryMonths} {row.recoveryMonths === 1 ? 'month' : 'months'}
            </span>
            <span role="cell">{formatInr(row.perMonthPaise)}</span>
            <span role="cell">
              {row.reference === ''
                ? MODE_LABEL[row.mode]
                : `${MODE_LABEL[row.mode]} · ${row.reference}`}
            </span>
          </div>
        ))}
        {isFetchNextPageError ? (
          <ErrorState
            onRetry={() => void fetchNextPage()}
            requestId={isApiError(history.error) ? history.error.requestId : null}
          />
        ) : (
          <div ref={sentinel} className={styles.sentinel} />
        )}
      </>
    );
  }
  return (
    <section className={styles.tableCard} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.tableTitle}>
        Advance history
      </h2>
      <div role="table" aria-labelledby={titleId} className={styles.table}>
        <div role="row" className={`${styles.headRow} ${styles.history}`}>
          <span role="columnheader">Entry</span>
          <span role="columnheader">Employee</span>
          <span role="columnheader">Amount</span>
          <span role="columnheader">Reason</span>
          <span role="columnheader">Paid on</span>
          <span role="columnheader">Recover over</span>
          <span role="columnheader">Per month</span>
          <span role="columnheader">Paid by</span>
        </div>
        {body}
      </div>
    </section>
  );
}
