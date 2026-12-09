import type { CashierRow } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import type { ReactElement } from 'react';

import { Button, initials, Toggle } from '@/shared/ui';

import styles from './Terminals.module.css';

const COLUMNS = [
  'Cashier',
  'Role',
  'Employee',
  'Counter now',
  'Bills',
  'Sales',
  'Avg bill',
  'Edits · refunds',
  'Active',
] as const;

/** "Cashiers" tab table (03 C.15, #77). PINs are never sent: "PIN ••••" is fixed text. */
export function CashiersTable({
  cashiers,
  busyCode,
  onResetPin,
  onToggle,
  onHistory,
}: {
  cashiers: readonly CashierRow[];
  busyCode: string | null;
  onResetPin: (c: CashierRow) => void;
  onToggle: (c: CashierRow, active: boolean) => void;
  onHistory: (c: CashierRow) => void;
}): ReactElement {
  return (
    <div className={styles.tableCard}>
      <div role="table" aria-label="Cashiers" className={styles.table}>
        <div role="row" className={styles.headRow}>
          {COLUMNS.map((c) => (
            <span key={c} role="columnheader">
              {c}
            </span>
          ))}
        </div>
        {cashiers.map((c) => {
          const manager = c.role === 'manager';
          const busy = busyCode === c.code;
          return (
            <div
              key={c.code}
              role="row"
              className={c.active ? styles.row : `${styles.row} ${styles.rowDisabled}`}
            >
              <span role="cell" className={styles.who}>
                <button
                  type="button"
                  className={styles.whoButton}
                  onClick={() => {
                    onHistory(c);
                  }}
                >
                  <span
                    className={manager ? styles.avatarManager : styles.avatarCashier}
                    aria-hidden="true"
                  >
                    {initials(c.name)}
                  </span>
                  <span className={styles.signedInText}>
                    <span className={styles.personName}>{c.name}</span>
                    <span className={styles.muted}>{c.code} · PIN ••••</span>
                  </span>
                </button>
              </span>
              <span role="cell">{manager ? 'Manager' : 'Cashier'}</span>
              <span role="cell">{c.employee?.code ?? '—'}</span>
              <span role="cell" className={c.counterNow === null ? undefined : styles.counterNow}>
                {c.counterNow?.terminalName ?? '—'}
              </span>
              <span role="cell">{c.today.bills}</span>
              <span role="cell">{formatInr(c.today.salesPaise)}</span>
              <span role="cell">
                {c.today.averageBillPaise === null ? '—' : formatInr(c.today.averageBillPaise)}
              </span>
              <span role="cell" className={c.today.edits > 0 ? styles.amber : undefined}>
                {c.today.edits > 0
                  ? `${String(c.today.edits)} · ${formatInr(c.today.refundedPaise)}`
                  : '—'}
              </span>
              <span role="cell" className={styles.activeCell}>
                <Button
                  variant="ghost"
                  size={32}
                  disabled={busy || !c.active}
                  onClick={() => {
                    onResetPin(c);
                  }}
                >
                  Reset PIN
                </Button>
                <Toggle
                  checked={c.active}
                  label=""
                  ariaLabel={`Active ${c.name}`}
                  disabled={busy}
                  onChange={(next) => {
                    onToggle(c, next);
                  }}
                />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
