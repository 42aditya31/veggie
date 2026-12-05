import { exportExpensesCsv, type ExpenseRow } from '@vp/admin-contracts';
import { formatDate, formatInr } from '@vp/domain';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { apiDownload, isApiError } from '@/shared/api';
import {
  Button,
  ChipGroup,
  ErrorState,
  Lightbox,
  SearchPill,
  Select,
  Skeleton,
  StatusChip,
  toastBus,
} from '@/shared/ui';

import type { ExpensesFilter } from '../api/keys';
import { useExpensesListQuery } from '../api/list-queries';
import { MODE_LABEL, monthLabel } from '../model/texts';
import styles from './Expenses.module.css';
import list from './List.module.css';
import { photoUrl } from './PhotoField';
import { swatchColor } from './swatch';

interface Category {
  id: number;
  name: string;
  color: string;
}

/** The current month and the two before it (03 C.14 month chips). */
export function monthChips(today: string): string[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return [0, 1, 2].map((back) => {
    const total = year * 12 + (month - 1) - back;
    return `${String(Math.floor(total / 12))}-${String((total % 12) + 1).padStart(2, '0')}`;
  });
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

function StatusCell({ row }: { row: ExpenseRow }): ReactElement {
  if (row.source === 'payroll') return <StatusChip tone="info">Payroll</StatusChip>;
  if (row.status === 'paid') return <StatusChip tone="success">Paid</StatusChip>;
  const due = row.dueOn === null ? '' : formatDate(row.dueOn);
  return row.overdue ? (
    <StatusChip tone="danger">Overdue {due}</StatusChip>
  ) : (
    <StatusChip tone="amber">Due {due}</StatusChip>
  );
}

/** "All expenses" tab (03 C.14, #56 infinite, #57 CSV). */
export function ListTab({
  filter,
  categories,
  today,
  canExport,
  searchText,
  onSearch,
  onFilter,
  rowHref,
}: {
  filter: ExpensesFilter;
  categories: readonly Category[];
  today: string;
  canExport: boolean;
  searchText: string;
  onSearch: (text: string) => void;
  onFilter: (patch: Record<string, string | null>) => void;
  rowHref: (row: ExpenseRow) => string;
}): ReactElement {
  const query = useExpensesListQuery(filter, true);
  const [exporting, setExporting] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  const names = new Map(categories.map((c) => [c.id, c]));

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

  const onExport = () => {
    if (exporting) return;
    setExporting(true);
    void apiDownload(exportExpensesCsv, {
      query: {
        month: filter.month,
        ...(filter.categoryId === undefined ? {} : { categoryId: filter.categoryId }),
        ...(filter.status === undefined ? {} : { status: filter.status }),
        ...(filter.q === undefined ? {} : { q: filter.q }),
      },
    })
      .then((file) => {
        const url = URL.createObjectURL(file.blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = file.filename ?? `veggie-point-expenses-${filter.month}.csv`;
        anchor.click();
        URL.revokeObjectURL(url);
        toastBus.show({ text: `${String(file.total ?? 0)} expenses exported` });
      })
      .catch((error: unknown) => {
        if (!isApiError(error)) return;
        const text =
          error.code === 'RATE_LIMITED'
            ? `Too many requests. Try again in ${String(error.retryAfterSeconds ?? 60)} s.`
            : error.message;
        toastBus.show({ tone: 'error', text });
      })
      .finally(() => {
        setExporting(false);
      });
  };

  const first = query.data?.pages[0];
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  let summary: string | null = null;
  if (first) {
    const { count, paidPaise, unpaidPaise } = first.summary;
    summary = `${plural(count, 'entry', 'entries')} · ${formatInr(paidPaise)} paid`;
    if (unpaidPaise > 0) summary += ` · ${formatInr(unpaidPaise)} to pay`;
  }

  let body: ReactElement;
  if (query.isError && !query.data) {
    body = (
      <ErrorState
        onRetry={() => void query.refetch()}
        requestId={isApiError(query.error) ? query.error.requestId : null}
      />
    );
  } else if (!query.data) {
    body = (
      <div className={styles.skeletonRow} aria-hidden="true">
        <Skeleton width="50%" height={16} />
      </div>
    );
  } else if (rows.length === 0) {
    body = (
      <p className={`${styles.empty} ${styles.skeletonRow}`}>No expenses match these filters.</p>
    );
  } else {
    body = (
      <>
        {rows.map((row) => {
          const category = names.get(row.categoryId);
          const sub =
            row.source === 'payroll'
              ? 'From Employees & salary'
              : [row.reference, row.note].filter((t) => t !== '').join(' · ') || '—';
          return (
            <div key={row.code} role="row" className={`${styles.row} ${list.row}`}>
              <span role="cell">{formatDate(row.date)}</span>
              <span role="cell" className={styles.code}>
                {row.code}
              </span>
              <span role="cell" className={styles.stack}>
                <Link to={rowHref(row)} className={list.payee}>
                  {row.payee}
                </Link>
                <span className={styles.listSub}>{sub}</span>
              </span>
              <span role="cell" className={list.category}>
                <span
                  className={styles.swatch}
                  style={{ background: swatchColor(category?.color) }}
                />
                {category?.name ?? '—'}
              </span>
              <span role="cell">{MODE_LABEL[row.mode]}</span>
              <span role="cell">{row.enteredBy?.name ?? 'Payroll'}</span>
              <span role="cell" className={`${styles.right} ${styles.strong}`}>
                {formatInr(row.amountPaise)}
              </span>
              <span role="cell">
                <StatusCell row={row} />
              </span>
              <span role="cell" className={list.bill}>
                {row.photoFileId === null ? (
                  '—'
                ) : (
                  <button
                    type="button"
                    className={list.thumbButton}
                    aria-label="Bill photo"
                    onClick={() => {
                      setViewing(row.photoFileId);
                    }}
                  >
                    <img src={photoUrl(row.photoFileId)} alt="" className={list.thumb} />
                  </button>
                )}
              </span>
            </div>
          );
        })}
        {isFetchNextPageError ? (
          <ErrorState
            onRetry={() => void fetchNextPage()}
            requestId={isApiError(query.error) ? query.error.requestId : null}
          />
        ) : (
          <div ref={sentinel} className={styles.sentinel} />
        )}
      </>
    );
  }

  const months = monthChips(today);
  return (
    <div className={styles.column}>
      <div className={styles.header}>
        <SearchPill placeholder="Paid to, reference or ID" value={searchText} onChange={onSearch} />
        <ChipGroup
          label="Month"
          value={filter.month}
          onChange={(value) => {
            onFilter({ month: value === months[0] ? null : value });
          }}
          options={[
            ...months.map((m) => ({ value: m, label: monthLabel(m) })),
            { value: 'all', label: 'All' },
          ]}
        />
        <Select
          label="Category"
          value={filter.categoryId === undefined ? '' : String(filter.categoryId)}
          onChange={(value) => {
            onFilter({ category: value === '' ? null : value });
          }}
          options={[
            { value: '', label: 'All categories' },
            ...categories.map((c) => ({ value: String(c.id), label: c.name })),
          ]}
        />
        <ChipGroup<'all' | 'paid' | 'unpaid'>
          label="Status"
          value={filter.status ?? 'all'}
          onChange={(value) => {
            onFilter({ status: value === 'all' ? null : value });
          }}
          options={[
            { value: 'all', label: 'All' },
            { value: 'paid', label: 'Paid' },
            { value: 'unpaid', label: 'To pay' },
          ]}
        />
      </div>
      <div className={styles.header}>
        <span className={list.summary}>{summary}</span>
        <span className={styles.listSub}>
          Salaries and advances come in automatically from Employees &amp; salary.
        </span>
        <span className={styles.spacer} />
        {canExport ? (
          <Button variant="secondary" icon="download" loading={exporting} onClick={onExport}>
            Export CSV
          </Button>
        ) : null}
      </div>
      <div className={`${styles.tableCard} vp-thin`}>
        <div role="table" aria-label="Expenses" className={`${styles.table} ${list.table}`}>
          <div role="row" className={`${styles.headRow} ${list.row}`}>
            <span role="columnheader">Date</span>
            <span role="columnheader">Entry</span>
            <span role="columnheader">Paid to</span>
            <span role="columnheader">Category</span>
            <span role="columnheader">Mode</span>
            <span role="columnheader">Entered by</span>
            <span role="columnheader" className={styles.right}>
              Amount
            </span>
            <span role="columnheader">Status</span>
            <span role="columnheader">Bill</span>
          </div>
          {body}
        </div>
      </div>
      {viewing === null ? null : (
        <Lightbox
          src={photoUrl(viewing)}
          alt="Bill photo"
          onClose={() => {
            setViewing(null);
          }}
        />
      )}
    </div>
  );
}
