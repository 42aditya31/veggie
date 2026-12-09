import type { CashierRow, TerminalRow } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import type { ReactElement } from 'react';

import { Button, initials, Select, StatusChip } from '@/shared/ui';

import {
  assignOptions,
  deviceLine,
  lastBillLabel,
  signedInSub,
  terminalStatus,
} from '../model/terminal-view';
import styles from './Terminals.module.css';

export interface TerminalCardActions {
  onEdit: () => void;
  onBills: () => void;
  onSignOut: () => void;
  onAssign: (cashierCode: string | null) => void;
  onLockToggle: () => void;
  onPair: () => void;
  onUnpair: () => void;
}

/** One counter on "Live terminals" (03 C.15, Admin v3 terminal card). */
export function TerminalCard({
  terminal: t,
  cashiers,
  now,
  busy,
  actions,
}: {
  terminal: TerminalRow;
  cashiers: readonly CashierRow[];
  now: Date;
  busy: boolean;
  actions: TerminalCardActions;
}): ReactElement {
  const status = terminalStatus(t.status);
  return (
    <article className={styles.card} aria-label={`${t.name} ${t.code}`}>
      <div className={styles.cardHead}>
        <span className={styles.monitor} aria-hidden="true">
          <Icon name="monitor" />
        </span>
        <span className={styles.titles}>
          <span className={styles.nameLine}>
            <span className={styles.name}>{t.name}</span>
            <span className={styles.code}>{t.code}</span>
          </span>
          <span className={styles.location}>{t.location}</span>
        </span>
        <StatusChip tone={status.tone}>{status.label}</StatusChip>
        <Button
          variant="ghost"
          size={32}
          icon="sliders"
          aria-label={`Edit ${t.name}`}
          onClick={actions.onEdit}
        />
      </div>
      {t.signedIn === null ? (
        <div className={styles.nobody}>No cashier signed in</div>
      ) : (
        <div className={styles.signedIn}>
          <span className={styles.avatarCashier} aria-hidden="true">
            {initials(t.signedIn.name)}
          </span>
          <span className={styles.signedInText}>
            <span className={styles.personName}>{t.signedIn.name}</span>
            <span className={styles.muted}>{signedInSub(t.signedIn)}</span>
          </span>
          <Button variant="dangerGhost" size={32} disabled={busy} onClick={actions.onSignOut}>
            Sign out
          </Button>
        </div>
      )}
      <div className={styles.tiles}>
        <div className={styles.tile}>
          <span className={styles.tileLabel}>Bills</span>
          <span className={styles.tileValue}>{t.billsToday}</span>
        </div>
        <div className={styles.tile}>
          <span className={styles.tileLabel}>Sales</span>
          <span className={styles.tileValue}>{formatInr(t.salesTodayPaise)}</span>
        </div>
        <div className={styles.tile}>
          <span className={styles.tileLabel}>Last bill</span>
          <span className={styles.tileValueSmall}>{lastBillLabel(t, now)}</span>
        </div>
      </div>
      <Select
        label="Assigned cashier"
        value={t.assignedCashier?.code ?? ''}
        options={assignOptions(t, cashiers)}
        onChange={(value) => {
          actions.onAssign(value === '' ? null : value);
        }}
      />
      <div className={styles.footer}>
        <span className={styles.device}>{deviceLine(t, now)}</span>
        <Button variant="ghost" size={32} onClick={actions.onBills}>
          Bills
        </Button>
        {t.paired ? (
          <Button variant="ghost" size={32} disabled={busy} onClick={actions.onUnpair}>
            Unpair
          </Button>
        ) : (
          <Button variant="tonal" size={32} disabled={busy} onClick={actions.onPair}>
            Pair device
          </Button>
        )}
        <Button
          variant="secondary"
          size={32}
          icon="lock"
          disabled={busy}
          onClick={actions.onLockToggle}
        >
          {t.locked ? 'Unlock' : 'Lock'}
        </Button>
      </div>
    </article>
  );
}
