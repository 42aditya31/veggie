import type { BillStatus } from '@vp/admin-contracts';
import type { ReceiptPaper } from '@vp/receipt';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useMeQuery } from '@/features/auth';
import { isApiError } from '@/shared/api';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import { ChipGroup, ErrorState, SearchPill, Skeleton } from '@/shared/ui';

import { useBillsQuery } from '../api/queries';
import { BillsTable } from '../components/BillsTable';
import styles from '../components/Invoices.module.css';
import { ReceiptPanel } from '../components/ReceiptPanel';

type TypeFilter = 'all' | 'counter' | 'edited';

/** "All" and "Counter" send no status filter; "Edited" sends `status=edited` [Confirmed mapping]. */
const STATUS: Record<TypeFilter, BillStatus[] | undefined> = {
  all: undefined,
  counter: undefined,
  edited: ['edited'],
};

/** `/invoices?type=&q=&paper=&bill=` (03 C.10). Bills are read-only in Admin (OD-33). */
export default function InvoicesPage(): ReactElement | null {
  const me = useMeQuery().data;
  const [params, setParams] = useSearchParams();
  const today = useBusinessDate();
  const rawType = params.get('type');
  const type: TypeFilter = rawType === 'counter' || rawType === 'edited' ? rawType : 'all';
  const paper: ReceiptPaper = params.get('paper') === '58' ? '58' : '80';
  const [q, setQ] = useState(params.get('q') ?? '');
  const debouncedQ = useDebouncedValue(q.trim(), 250);
  const status = STATUS[type];
  const bills = useBillsQuery({
    ...(debouncedQ === '' ? {} : { q: debouncedQ }),
    ...(status === undefined ? {} : { status }),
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

  const setParam = (key: string, value: string | null, push = false) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: !push },
    );
  };

  useEffect(() => {
    setParam('q', debouncedQ === '' ? null : debouncedQ);
    // Only the debounced search goes to the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ]);

  if (me === undefined) return null;
  const rows = bills.data?.pages.flatMap((p) => p.items) ?? [];
  // No `bill` param: the first row is previewed, not written to the URL [Confirmed].
  const selected = params.get('bill') ?? rows[0]?.billNo ?? null;
  const filtered = type !== 'all' || debouncedQ !== '';

  const hrefOf = (billNo: string) => {
    const next = new URLSearchParams(params);
    next.set('bill', billNo);
    return `?${next.toString()}`;
  };

  let list: ReactElement;
  if (bills.isError && !bills.data) {
    list = (
      <ErrorState
        onRetry={() => void bills.refetch()}
        requestId={isApiError(bills.error) ? bills.error.requestId : null}
      />
    );
  } else if (bills.data === undefined) {
    list = <Skeleton width="100%" height={420} />;
  } else {
    list = (
      <BillsTable
        rows={rows}
        selected={selected}
        today={today}
        hrefOf={hrefOf}
        emptyText={filtered ? 'No bills for this filter.' : 'Bills from the counters appear here.'}
        sentinel={hasNextPage ? sentinel : null}
      />
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.left}>
        <div className={styles.toolbar}>
          <SearchPill placeholder="Bill number or customer" value={q} onChange={setQ} />
          <ChipGroup<TypeFilter>
            label="Bill type"
            value={type}
            onChange={(value) => {
              setParam('type', value === 'all' ? null : value);
            }}
            options={[
              { value: 'all', label: 'All' },
              { value: 'counter', label: 'Counter' },
              { value: 'edited', label: 'Edited' },
            ]}
          />
        </div>
        {list}
        {isFetchNextPageError ? (
          <ErrorState
            onRetry={() => void fetchNextPage()}
            requestId={isApiError(bills.error) ? bills.error.requestId : null}
          />
        ) : null}
      </div>
      <ReceiptPanel
        billNo={selected}
        paper={paper}
        onPaper={(value) => {
          setParam('paper', value === '80' ? null : value);
        }}
        canReprint={me.permissions.includes('invoices:reprint')}
      />
    </div>
  );
}
