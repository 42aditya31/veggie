import { businessDate, formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { useEffect, useRef } from 'react';

import { type BillScope, useUiStore } from '@/features/shell';
import { isApiError } from '@/shared/api/api-error';
import { useCurrentSession } from '@/shared/api/queries';
import { Spinner } from '@/shared/ui/Spinner';

import { useBills } from '../api/use-bills';
import { modesLabel, rowTime } from '../lib/bill-labels';
import styles from './BillHistory.module.css';

/** The list column (05 §C.8.2, POS v3 L117–125). */
export function BillList({
  scope,
  q,
  selected,
  editing,
}: {
  scope: BillScope;
  q: string;
  selected: string | null;
  editing: boolean;
}) {
  const ui = useUiStore.getState;
  const terminalName = useCurrentSession().data?.terminal.name ?? 'Counter';
  const bills = useBills(scope, q);
  const pages = bills.data?.pages ?? [];
  const rows = pages.flatMap((p) => p.items);
  const first = pages[0];
  const today = businessDate(new Date());
  const sentinel = useRef<HTMLDivElement>(null);

  // First bill of the list selected when none is chosen ([Confirmed] L469).
  useEffect(() => {
    const firstRow = rows[0];
    if (selected === null && firstRow !== undefined && !editing) ui().selectBill(firstRow.billNo);
  }, [rows, selected, editing, ui]);

  // The next page when the end of the list scrolls into view (paging; no virtualiser yet, PF-OQ-14).
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = bills;
  useEffect(() => {
    const el = sentinel.current;
    if (el === null || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && hasNextPage && !isFetchingNextPage)
        void fetchNextPage();
    });
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const scopes: { key: BillScope; label: string; count: number | undefined }[] = [
    { key: 'mine', label: 'My bills', count: first?.scopeCounts.mine },
    { key: 'counter', label: terminalName, count: first?.scopeCounts.counter },
    { key: 'all', label: 'All counters', count: first?.scopeCounts.all },
  ];

  return (
    <section className={styles.listCard} aria-label="Bills">
      <div className={styles.listHead}>
        <button
          type="button"
          className={styles.back}
          aria-keyshortcuts="Escape"
          onClick={() => {
            ui().closeHistory();
          }}
        >
          <span className={styles.icon}>
            <Icon name="arrowLeft" />
          </span>
          Billing<span className={styles.key}>Esc</span>
        </button>
        <h2 className={styles.title}>Bill history</h2>
        <span className={styles.grow} />
        <div className={styles.scopes} role="tablist" aria-label="Which bills">
          {scopes.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={scope === s.key}
              disabled={editing}
              className={scope === s.key ? styles.scopeOn : styles.scopeOff}
              onClick={() => {
                ui().setScope(s.key);
              }}
            >
              {s.label}
              <span className={styles.scopeCount}>{s.count ?? ''}</span>
            </button>
          ))}
        </div>
      </div>
      <div className={styles.searchRow}>
        <label className={styles.search}>
          <span className={styles.icon}>
            <Icon name="search" />
          </span>
          <input
            className={styles.searchInput}
            aria-label="Search bills"
            placeholder="Bill number, customer or item"
            value={q}
            disabled={editing}
            onChange={(e) => {
              ui().setQuery(e.target.value);
            }}
          />
        </label>
        <span className={styles.grow} />
        {first !== undefined && (
          <span className={styles.summary}>
            {first.summary.count} bills · {formatInr(first.summary.totalPaise)}
          </span>
        )}
      </div>
      <div className={styles.tableHead}>
        <span>Bill</span>
        <span>Time</span>
        <span>Cashier · counter</span>
        <span className={styles.right}>Items</span>
        <span>Payment</span>
        <span className={styles.right}>Amount</span>
      </div>
      <div className={styles.rows}>
        {bills.isPending &&
          Array.from({ length: 6 }, (_, i) => <span key={i} className={styles.rowPlaceholder} />)}
        {bills.isError && rows.length === 0 && (
          <div className={styles.notice} role="alert">
            <span>Something went wrong. Try again.</span>
            <button type="button" className={styles.retry} onClick={() => void bills.refetch()}>
              Try again
            </button>
            {isApiError(bills.error) && bills.error.requestId !== null && (
              <span className={styles.details}>Request {bills.error.requestId}</span>
            )}
          </div>
        )}
        {bills.isSuccess && rows.length === 0 && (
          <div className={styles.empty}>No bills here yet.</div>
        )}
        {rows.map((r) => {
          const on = r.billNo === selected;
          return (
            <button
              key={r.billNo}
              type="button"
              className={on ? styles.rowOn : styles.row}
              aria-pressed={on}
              disabled={editing && !on}
              onClick={() => {
                ui().selectBill(r.billNo);
              }}
            >
              <span className={styles.rowBill}>
                <span className={styles.mono}>{r.billNo}</span>
                {r.status === 'edited' && <span className={styles.chipEdited}>Edited</span>}
                {r.status === 'voided' && <span className={styles.chipVoided}>Voided</span>}
              </span>
              <span>{rowTime(r.createdAt, r.businessDate, today)}</span>
              <span className={styles.rowWho}>
                <span>
                  {r.cashier.shortName} · {r.terminal.name}
                </span>
                <span className={styles.rowCustomer}>{r.customerName}</span>
              </span>
              <span className={styles.right}>{r.itemCount}</span>
              <span>{modesLabel(r.paymentModes)}</span>
              <span className={r.status === 'voided' ? styles.amountVoid : styles.amount}>
                {formatInr(r.totalPaise)}
              </span>
            </button>
          );
        })}
        {isFetchingNextPage && (
          <div className={styles.more}>
            <Spinner />
          </div>
        )}
        <div ref={sentinel} aria-hidden />
      </div>
    </section>
  );
}
