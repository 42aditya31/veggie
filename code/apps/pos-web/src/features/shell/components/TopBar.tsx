import { Icon } from '@vp/ui-tokens/icons';
import type { ReactNode } from 'react';

import { useCurrentSession, useSessionSummary } from '@/shared/api/queries';
import { MonogramTile } from '@/shared/ui/MonogramTile';

import { useUiStore } from '../stores/ui-store';
import styles from './TopBar.module.css';
import { UpdatePill } from './UpdatePill';

/**
 * The billing top bar (05 §C.3.1). M1 renders the logo tile, the counter/cashier button, the
 * search (passed in by the billing screen), the update pill and the next-bill preview; Bill history
 * and the device chips come with M4–M5.
 */
export function TopBar({ search }: { search?: ReactNode }) {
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
      <UpdatePill />
      <span className={styles.nextBill}>{nextBill}</span>
    </header>
  );
}
