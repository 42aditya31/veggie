import { formatInr, formatMobile } from '@vp/domain';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { useMeQuery } from '@/features/auth';
import { isApiError } from '@/shared/api';
import { formatAgo } from '@/shared/lib/format';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import { useNow } from '@/shared/lib/use-now';
import { ChipGroup, ErrorState, initials, SearchPill, Skeleton, StatusChip } from '@/shared/ui';

import { useCustomersQuery } from '../api/queries';
import { CustomerDrawer } from '../components/CustomerDrawer';
import styles from '../components/Customers.module.css';
import { customerTags } from '../model/customer-view';

type Filter = 'all' | 'udhaar';
const COLUMNS = ['Customer', 'Pincode', 'Type', 'Visits', 'Lifetime', 'Last seen', 'Due'];
const RIGHT = new Set(['Visits', 'Lifetime', 'Due']);

/** `/customers?filter=&q=&customer=` (03 C.9). The POS creates customers; Admin never edits them. */
export default function CustomersPage(): ReactElement | null {
  const me = useMeQuery().data;
  const [params, setParams] = useSearchParams();
  const filter: Filter = params.get('filter') === 'udhaar' ? 'udhaar' : 'all';
  const [q, setQ] = useState(params.get('q') ?? '');
  const debouncedQ = useDebouncedValue(q.trim(), 250);
  const customers = useCustomersQuery({
    filter,
    ...(debouncedQ === '' ? {} : { q: debouncedQ }),
  });
  const now = useNow();
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = customers;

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

  const setParam = (key: string, value: string | null) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  };

  useEffect(() => {
    setParam('q', debouncedQ === '' ? null : debouncedQ);
    // Only the debounced search goes to the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ]);

  if (me === undefined) return null;
  const summary = customers.data?.pages[0]?.summary;
  const rows = customers.data?.pages.flatMap((p) => p.items) ?? [];
  const openId = Number(params.get('customer'));
  const hrefOf = (id: number) => {
    const next = new URLSearchParams(params);
    next.set('customer', String(id));
    return `?${next.toString()}`;
  };

  let table: ReactElement;
  if (customers.isError && customers.data === undefined) {
    table = (
      <ErrorState
        onRetry={() => void customers.refetch()}
        requestId={isApiError(customers.error) ? customers.error.requestId : null}
      />
    );
  } else if (customers.data === undefined) {
    table = <Skeleton width="100%" height={420} />;
  } else {
    const searching = debouncedQ !== '' || filter !== 'all';
    table = (
      <div className={styles.tableCard}>
        <div role="table" aria-label="Customers" className={styles.table}>
          <div role="row" className={styles.headRow}>
            {COLUMNS.map((c) => (
              <span key={c} role="columnheader" className={RIGHT.has(c) ? styles.num : undefined}>
                {c}
              </span>
            ))}
          </div>
          {rows.length === 0 ? (
            <div role="row">
              <span role="cell" className={styles.empty}>
                {searching
                  ? 'No customers match.'
                  : 'Customers appear here when the counter adds a mobile number to a bill.'}
              </span>
            </div>
          ) : (
            rows.map((c) => (
              <div key={c.id} role="row" className={styles.row}>
                <span role="cell">
                  <Link to={hrefOf(c.id)} className={styles.who}>
                    <span className={styles.avatar} aria-hidden="true">
                      {initials(c.name)}
                    </span>
                    <span className={styles.names}>
                      <span className={styles.name}>{c.name}</span>
                      <span className={styles.mobile}>{formatMobile(c.mobile)}</span>
                    </span>
                  </Link>
                </span>
                <span role="cell" className={styles.muted}>
                  {c.pincode}
                </span>
                <span role="cell" className={styles.tags}>
                  {customerTags(c.tags).map((t) => (
                    <StatusChip key={t.label} tone={t.tone}>
                      {t.label}
                    </StatusChip>
                  ))}
                </span>
                <span role="cell" className={styles.num}>
                  {c.visits}
                </span>
                <span role="cell" className={styles.amount}>
                  {formatInr(c.lifetimeSpendPaise)}
                </span>
                <span role="cell" className={styles.muted}>
                  {formatAgo(c.lastSeenAt, now)}
                </span>
                <span role="cell" className={c.udhaarDuePaise > 0 ? styles.due : styles.noDue}>
                  {c.udhaarDuePaise > 0 ? formatInr(c.udhaarDuePaise) : '—'}
                </span>
              </div>
            ))
          )}
        </div>
        {hasNextPage ? <div ref={sentinel} className={styles.sentinel} /> : null}
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <SearchPill placeholder="Name or mobile" value={q} onChange={setQ} />
        <ChipGroup<Filter>
          label="Customer filter"
          value={filter}
          onChange={(value) => {
            setParam('filter', value === 'all' ? null : value);
          }}
          options={[
            {
              value: 'all',
              label: summary === undefined ? 'All' : `All ${String(summary.allCount)}`,
            },
            {
              value: 'udhaar',
              label: summary === undefined ? 'Udhaar' : `Udhaar ${String(summary.udhaarCount)}`,
            },
          ]}
        />
        <span className={styles.spacer} />
        {summary === undefined ? null : (
          <span className={styles.outstanding}>
            Udhaar outstanding {formatInr(summary.udhaarOutstandingPaise)}
          </span>
        )}
      </div>
      {table}
      {isFetchNextPageError ? (
        <ErrorState
          onRetry={() => void fetchNextPage()}
          requestId={isApiError(customers.error) ? customers.error.requestId : null}
        />
      ) : null}
      {Number.isInteger(openId) && openId > 0 ? (
        <CustomerDrawer
          key={openId}
          id={openId}
          canReceive={me.permissions.includes('customers:receive_payment')}
          onClose={() => {
            setParam('customer', null);
          }}
        />
      ) : null}
    </div>
  );
}
