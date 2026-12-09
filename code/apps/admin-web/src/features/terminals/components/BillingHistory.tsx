import type { BillStatus, CashierRow, TerminalRow } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { type ReactElement, Fragment, useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { billType, editLogLine, paymentLabel, useBillsQuery } from '@/features/invoices';
import { isApiError } from '@/shared/api';
import { formatClock } from '@/shared/lib/labels';
import { ChipGroup, ErrorState, Skeleton, StatusChip } from '@/shared/ui';

import styles from './Terminals.module.css';

const ALL = '';
const COLUMNS = ['Bill', 'Time', 'Cashier', 'Counter', 'Items', 'Payment', 'Amount', 'Status'];

export interface HistoryFilter {
  cashier: string;
  terminal: string;
  status: BillStatus | '';
}

/**
 * "Billing history" (03 C.15): today's bills from every counter (#31 with `from = to = today`,
 * `include=edits`), filterable by cashier, counter and status, with each edit's log line.
 */
export function BillingHistory({
  today,
  cashiers,
  terminals,
  filter,
  onFilter,
}: {
  today: string;
  cashiers: readonly CashierRow[];
  terminals: readonly TerminalRow[];
  filter: HistoryFilter;
  onFilter: (patch: Partial<HistoryFilter>) => void;
}): ReactElement {
  const bills = useBillsQuery({
    from: today,
    to: today,
    include: 'edits',
    ...(filter.cashier === ALL ? {} : { cashier: filter.cashier }),
    ...(filter.terminal === ALL ? {} : { terminal: filter.terminal }),
    ...(filter.status === '' ? {} : { status: [filter.status] }),
  });
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = bills;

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

  const summary = bills.data?.pages[0]?.summary;
  const rows = bills.data?.pages.flatMap((p) => p.items) ?? [];

  let body: ReactElement;
  if (bills.isError && !bills.data) {
    body = (
      <ErrorState
        onRetry={() => void bills.refetch()}
        requestId={isApiError(bills.error) ? bills.error.requestId : null}
      />
    );
  } else if (bills.data === undefined) {
    body = <Skeleton width="100%" height={320} />;
  } else {
    body = (
      <div className={styles.tableCard}>
        <div role="table" aria-label="Billing history" className={styles.historyTable}>
          <div role="row" className={styles.historyHead}>
            {COLUMNS.map((c) => (
              <span key={c} role="columnheader">
                {c}
              </span>
            ))}
          </div>
          {rows.length === 0 ? (
            <div role="row">
              <span role="cell" className={styles.historyEmpty}>
                No bills for this filter.
              </span>
            </div>
          ) : (
            rows.map((r) => {
              const type = billType(r.status);
              const pay = paymentLabel(r.payments);
              const edits = r.edits ?? [];
              return (
                <Fragment key={r.billNo}>
                  <div role="row" className={styles.historyRow}>
                    <span role="cell">
                      <Link
                        to={`/invoices?bill=${encodeURIComponent(r.billNo)}`}
                        className={styles.billLink}
                      >
                        {r.billNo}
                      </Link>
                    </span>
                    <span role="cell">{formatClock(r.createdAt)}</span>
                    <span role="cell">
                      {r.cashier.shortName} · {r.cashier.code}
                    </span>
                    <span role="cell">{r.terminal.name}</span>
                    <span role="cell">{r.itemCount}</span>
                    <span role="cell">
                      {[pay.text, ...pay.refunds].filter((x) => x !== '').join(' · ')}
                    </span>
                    <span
                      role="cell"
                      className={r.status === 'voided' ? styles.amountVoided : styles.amountCell}
                    >
                      {formatInr(r.totalPaise)}
                    </span>
                    <span role="cell">
                      <StatusChip tone={type.tone}>
                        {r.status === 'completed' ? 'Completed' : type.label}
                      </StatusChip>
                    </span>
                  </div>
                  {edits.length === 0 ? null : (
                    <div role="row" className={styles.editLog}>
                      <span role="cell">{edits.map(editLogLine).join('  |  ')}</span>
                    </div>
                  )}
                </Fragment>
              );
            })
          )}
        </div>
        {hasNextPage ? <div ref={sentinel} className={styles.sentinel} /> : null}
      </div>
    );
  }

  return (
    <div className={styles.history}>
      <div className={styles.filters}>
        <ChipGroup
          label="Cashier"
          value={filter.cashier}
          onChange={(cashier) => {
            onFilter({ cashier });
          }}
          options={[
            { value: ALL, label: 'All cashiers' },
            ...cashiers.map((c) => ({ value: c.code, label: `${c.shortName} · ${c.code}` })),
          ]}
        />
        <ChipGroup
          label="Counter"
          value={filter.terminal}
          onChange={(terminal) => {
            onFilter({ terminal });
          }}
          options={[
            { value: ALL, label: 'All counters' },
            ...terminals.map((t) => ({ value: t.code, label: t.name })),
          ]}
        />
        <ChipGroup<BillStatus | ''>
          label="Status"
          value={filter.status}
          onChange={(status) => {
            onFilter({ status });
          }}
          options={[
            { value: '', label: 'Any status' },
            { value: 'completed', label: 'Completed' },
            { value: 'edited', label: 'Edited' },
            { value: 'voided', label: 'Voided' },
          ]}
        />
      </div>
      {summary === undefined ? null : (
        <ul className={styles.strip} aria-label="Billing history totals">
          {(
            [
              ['Bills', String(summary.bills)],
              ['Sales', formatInr(summary.salesPaise)],
              ['Cash (net)', formatInr(summary.cashNetPaise)],
              ['UPI (net)', formatInr(summary.upiNetPaise)],
              ['Udhaar', formatInr(summary.udhaarPaise)],
              [
                'Edits · refunds',
                `${String(summary.editCount)} · ${formatInr(summary.refundedPaise)}`,
              ],
            ] as const
          ).map(([label, value]) => (
            <li key={label} className={styles.stripItem}>
              <span className={styles.tileLabel}>{label}</span>
              <span className={styles.stripValue}>{value}</span>
            </li>
          ))}
        </ul>
      )}
      {body}
      {isFetchNextPageError ? (
        <ErrorState
          onRetry={() => void fetchNextPage()}
          requestId={isApiError(bills.error) ? bills.error.requestId : null}
        />
      ) : null}
    </div>
  );
}
