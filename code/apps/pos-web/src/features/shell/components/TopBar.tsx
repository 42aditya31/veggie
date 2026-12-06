import { Icon } from '@vp/ui-tokens/icons';
import type { ReactNode } from 'react';

import { useCurrentSession, useSessionSummary } from '@/shared/api/queries';
import { MonogramTile } from '@/shared/ui/MonogramTile';

import { useUiStore } from '../stores/ui-store';
import styles from './TopBar.module.css';
import { UpdatePill } from './UpdatePill';

/** "Bill history" + F6; filled while open (05 §C.3.1 #5). */
function HistoryButton() {
  const open = useUiStore((s) => s.history.kind !== 'closed');
  return (
    <button
      type="button"
      className={open ? styles.historyOn : styles.history}
      aria-pressed={open}
      aria-keyshortcuts="F6"
      onClick={() => {
        const ui = useUiStore.getState();
        if (open) ui.closeHistory();
        else ui.openHistory();
      }}
    >
      <span className={styles.historyIcon}>
        <Icon name="receipt" />
      </span>
      Bill history<span className={styles.historyKey}>F6</span>
    </button>
  );
}

/**
 * The billing top bar (05 §C.3.1). The search and the device chips are passed in by the billing
 * screen, so the shell never imports a feature.
 */
export function TopBar({ search, devices }: { search?: ReactNode; devices?: ReactNode }) {
  const session = useCurrentSession().data;
  const nextBill = useSessionSummary().data?.nextBillNoPreview ?? '—';
  return (
    <header className={styles.bar}>
      <MonogramTile size={40} />
      <button
        type="button"
        className={styles.counter}
        aria-haspopup="dialog"
        onClick={() => {
          useUiStore.getState().togglePopover('cashierMenu');
        }}
      >
        <span className={styles.line1}>
          {session?.terminal.name ?? 'Counter'}
          <span className={styles.code}>{session?.terminal.code ?? ''}</span>
          <span className={styles.chevron}>
            <Icon name="chevronDown" />
          </span>
        </span>
        <span className={styles.line2}>
          {session === undefined
            ? ''
            : `${session.cashier.shortName} · ${session.cashier.role} · ${session.cashier.code}`}
        </span>
      </button>
      {search}
      <span className={styles.spacer} />
      <HistoryButton />
      {devices}
      <UpdatePill />
      <span className={styles.nextBill}>{nextBill}</span>
    </header>
  );
}
