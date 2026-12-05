import { formatInr } from '@vp/domain';
import { useEffect, useRef } from 'react';

import { useUiStore } from '@/features/shell';
import { useCurrentSession, useSessionSummary } from '@/shared/api/queries';
import { formatTime } from '@/shared/lib/format';

import { useSignOut } from '../api/use-sign-out';
import styles from './CashierMenu.module.css';

/** The cashier menu popover (05 §C.9, POS v3 L168–175). */
export function CashierMenu() {
  const open = useUiStore((s) => s.popover.kind === 'cashierMenu');
  if (!open) return null;
  return <Menu />;
}

function Menu() {
  const session = useCurrentSession();
  // Refetched every time the menu opens (staleTime 0).
  const summary = useSessionSummary();
  const signOut = useSignOut();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.focus();
  }, []);

  const s = session.data;
  const stat = (value: string | undefined) =>
    summary.isSuccess && value !== undefined ? value : '—';

  return (
    <>
      {/* A click outside closes the menu (design); Esc does too (05 §B.11.2). */}
      <button
        type="button"
        className={styles.catcher}
        data-testid="popover-catcher"
        aria-label="Close menu"
        tabIndex={-1}
        onClick={() => {
          useUiStore.getState().closePopover();
        }}
      />
      <div
        ref={card}
        className={styles.card}
        role="dialog"
        aria-labelledby="vp-menu-name"
        tabIndex={-1}
      >
        <div className={styles.head}>
          <span id="vp-menu-name" className={styles.name}>
            {s === undefined ? '' : `${s.cashier.name} · ${s.cashier.code}`}
          </span>
          <span className={styles.sub}>
            {s === undefined
              ? ''
              : `${s.terminal.name} (${s.terminal.code}) · ${s.terminal.location} · since ${formatTime(s.session.startedAt)}`}
          </span>
        </div>
        <div className={styles.stats}>
          <div className={styles.stat}>
            <span className={styles.statLabel}>My bills today</span>
            <span className={styles.statValue}>{stat(summary.data?.billsToday.toString())}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>My sales</span>
            <span className={styles.statValue}>
              {stat(
                summary.data === undefined ? undefined : formatInr(summary.data.salesTodayPaise),
              )}
            </span>
          </div>
        </div>
        {summary.isError && (
          <button type="button" className={styles.retry} onClick={() => void summary.refetch()}>
            Try again
          </button>
        )}
        <button type="button" className={styles.signOut} onClick={signOut}>
          Sign out · switch cashier
        </button>
      </div>
    </>
  );
}
