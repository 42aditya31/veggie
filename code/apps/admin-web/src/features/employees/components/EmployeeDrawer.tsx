import type { EmployeeDetail, StaffPayment } from '@vp/admin-contracts';
import { formatDate, formatInr, formatPayMonth } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, type ReactNode, useId, useState } from 'react';

import { isApiError } from '@/shared/api';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import {
  Avatar,
  Button,
  ConfirmDialog,
  Drawer,
  ErrorState,
  Notice,
  Skeleton,
  StatusChip,
} from '@/shared/ui';

import { useAdvanceOptionsQuery, useEmployeeQuery } from '../api/queries';
import { advanceTileSub, PAY_STATUS, tenureLabel } from '../model/payroll';
import { EditDetailsForm } from './EditDetailsForm';
import styles from './Employees.module.css';
import { MASKED, money } from './masked';
import { PayForm } from './PayForm';

interface EmployeeDrawerProps {
  code: string;
  permissions: readonly string[];
  onClose: () => void;
  /** "Pay advance" (`?advance={code}` on the page that hosts the drawer). */
  onPayAdvance: (code: string) => void;
}

/**
 * Employee drawer (03 C.13; exported for Expenses): #43 always refetched on open, #53 for the
 * advance card. The Manager sees every amount masked and no Edit or pay controls.
 */
export function EmployeeDrawer({
  code,
  permissions,
  onClose,
  onPayAdvance,
}: EmployeeDrawerProps): ReactElement {
  const query = useEmployeeQuery(code);
  // Data fetched since the drawer opened (never an older cached copy). A later refetch that fails
  // keeps it on screen — forms and their Idempotency-Keys must survive a bad connection.
  const [openedAt] = useState(() => Date.now());
  const employee =
    query.data !== undefined && query.dataUpdatedAt >= openedAt ? query.data : undefined;
  const canEdit = permissions.includes('employees:manage');
  const [editing, setEditing] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const [discard, setDiscard] = useState<'close' | 'cancel' | null>(null);

  const requestClose = () => {
    if (editing && editDirty) setDiscard('close');
    else onClose();
  };

  let body: ReactElement;
  if (query.isError && employee === undefined) {
    body = (
      <ErrorState
        onRetry={() => void query.refetch()}
        requestId={isApiError(query.error) ? query.error.requestId : null}
      />
    );
  } else if (employee === undefined) {
    body = (
      <div className={styles.drawerBody} aria-hidden="true">
        <Skeleton width="100%" height={80} />
        <Skeleton width="100%" height={180} />
        <Skeleton width="100%" height={240} />
      </div>
    );
  } else {
    body = (
      <DrawerContent
        employee={employee}
        permissions={permissions}
        editing={editing}
        refreshFailed={query.isRefetchError}
        onEditDirty={setEditDirty}
        onEditCancel={() => {
          if (editDirty) setDiscard('cancel');
          else setEditing(false);
        }}
        onEditDone={() => {
          setEditDirty(false);
          setEditing(false);
        }}
        onPayAdvance={onPayAdvance}
      />
    );
  }

  return (
    <Drawer
      title={employee?.name ?? query.data?.name ?? code}
      sub={
        employee
          ? `${employee.code} · ${employee.designation} · ${employee.status === 'active' ? 'Active' : 'Inactive'}`
          : undefined
      }
      leading={<Avatar name={employee?.name ?? code} size={44} />}
      actions={
        employee && canEdit && !editing ? (
          <Button
            variant="secondary"
            onClick={() => {
              setEditing(true);
            }}
          >
            Edit
          </Button>
        ) : undefined
      }
      width={640}
      onClose={requestClose}
    >
      {body}
      {discard === null ? null : (
        <ConfirmDialog
          title="Discard changes?"
          body="Your changes to this employee are not saved."
          confirmLabel="Discard"
          tone="danger"
          onConfirm={() => {
            const reason = discard;
            setDiscard(null);
            setEditDirty(false);
            setEditing(false);
            if (reason === 'close') onClose();
          }}
          onCancel={() => {
            setDiscard(null);
          }}
        />
      )}
    </Drawer>
  );
}

function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className={styles.tile}>
      <span id={id} className={styles.tileLabel}>
        {label}
      </span>
      <span className={styles.tileValue}>{value}</span>
      {sub === undefined || sub === null ? null : <span className={styles.sub}>{sub}</span>}
    </div>
  );
}

function DrawerContent({
  employee,
  permissions,
  editing,
  refreshFailed,
  onEditDirty,
  onEditCancel,
  onEditDone,
  onPayAdvance,
}: {
  employee: EmployeeDetail;
  permissions: readonly string[];
  editing: boolean;
  refreshFailed: boolean;
  onEditDirty: (dirty: boolean) => void;
  onEditCancel: () => void;
  onEditDone: () => void;
  onPayAdvance: (code: string) => void;
}): ReactElement {
  const today = useBusinessDate();
  const canPay = permissions.includes('payroll:pay');
  const canPayAdvance = permissions.includes('advances:pay');
  const active = employee.status === 'active';
  const { stats } = employee;
  const amountsHidden = employee.monthlySalaryPaise === undefined;

  const advanceSub = advanceTileSub(stats.advanceBalancePaise, stats.advanceEmiPaise);

  return (
    <div className={styles.drawerBody}>
      {refreshFailed ? (
        <Notice tone="amber">Showing saved data. Couldn&apos;t refresh.</Notice>
      ) : null}
      <div className={styles.tiles}>
        <Tile
          label="Monthly salary"
          value={money(employee.monthlySalaryPaise)}
          sub={employee.shiftText}
        />
        <Tile
          label="Joined"
          value={formatDate(employee.joinedOn)}
          sub={tenureLabel(employee.joinedOn, today)}
        />
        <Tile
          label={`Salary paid in ${today.slice(0, 4)}`}
          value={money(stats.salaryPaidThisYearPaise)}
          sub={`${String(stats.salaryPaymentsCount)} payments on file`}
        />
        <Tile
          label="Advance outstanding"
          value={money(stats.advanceBalancePaise)}
          sub={advanceSub}
        />
      </div>
      <SalaryCardView
        employee={employee}
        canPay={canPay && active && !amountsHidden}
        hidden={amountsHidden}
      />
      <AdvanceCard
        employee={employee}
        canPayAdvance={canPayAdvance && active}
        onPayAdvance={onPayAdvance}
      />
      {editing ? (
        <EditDetailsForm
          employee={employee}
          onDirtyChange={onEditDirty}
          onCancel={onEditCancel}
          onDone={onEditDone}
        />
      ) : (
        <DetailsCard employee={employee} />
      )}
      <HistoryCard employee={employee} />
    </div>
  );
}

function SalaryCardView({
  employee,
  canPay,
  hidden,
}: {
  employee: EmployeeDetail;
  canPay: boolean;
  hidden: boolean;
}): ReactElement | null {
  const [paying, setPaying] = useState(false);
  const card = employee.salaryCard;
  if (card === null) return null;
  const status = PAY_STATUS[card.status];
  const month = formatPayMonth(card.payMonth);
  const { paidPaise, duePaise, grossPaise, recoveryPaise, leftPaise } = card;
  const pct =
    paidPaise !== undefined && duePaise !== undefined && duePaise > 0
      ? Math.min(100, Math.round((paidPaise / duePaise) * 100))
      : 0;

  return (
    <section className={styles.card} aria-label={`${month} salary`}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>{month} salary</h3>
        <StatusChip tone={status.tone}>{status.label}</StatusChip>
      </div>
      {hidden || paidPaise === undefined || duePaise === undefined ? (
        <>
          <p className={styles.line}>due {formatDate(card.dueOn)}</p>
          <p className={styles.lock}>
            <Icon name="lock" />
            Only the owner can see amounts and pay salaries.
          </p>
        </>
      ) : (
        <>
          <p className={styles.line}>
            Paid {formatInr(paidPaise)} of {formatInr(duePaise)} · due {formatDate(card.dueOn)}
          </p>
          <div className={styles.progress} aria-hidden="true">
            <span className={styles.progressBar} style={{ width: `${String(pct)}%` }} />
          </div>
          {recoveryPaise !== undefined && recoveryPaise > 0 && grossPaise !== undefined ? (
            <div className={styles.breakdown}>
              <span className={styles.breakRow}>
                <span>Gross salary</span>
                <span>{formatInr(grossPaise)}</span>
              </span>
              <span className={`${styles.breakRow} ${styles.recovery}`}>
                <span>
                  {card.recoveryBooked
                    ? 'Advance recovered'
                    : 'Advance recovery · deducted on payment'}
                </span>
                <span>− {formatInr(recoveryPaise)}</span>
              </span>
              <span className={`${styles.breakRow} ${styles.strong}`}>
                <span>Net payable</span>
                <span>{formatInr(duePaise)}</span>
              </span>
            </div>
          ) : null}
          {canPay && leftPaise !== undefined ? (
            paying ? (
              <PayForm
                employee={employee}
                card={{ leftPaise, payMonth: card.payMonth }}
                onDone={() => {
                  setPaying(false);
                }}
              />
            ) : (
              <div className={styles.actions}>
                <Button
                  size={44}
                  onClick={() => {
                    setPaying(true);
                  }}
                >
                  {leftPaise > 0 ? `Pay ${formatInr(leftPaise)}` : 'Pay advance or bonus'}
                </Button>
              </div>
            )
          ) : null}
        </>
      )}
    </section>
  );
}

function AdvanceCard({
  employee,
  canPayAdvance,
  onPayAdvance,
}: {
  employee: EmployeeDetail;
  canPayAdvance: boolean;
  onPayAdvance: (code: string) => void;
}): ReactElement {
  const options = useAdvanceOptionsQuery(canPayAdvance);
  const option = options.data?.items.find((o) => o.code === employee.code);
  const hidden = employee.stats.advanceBalancePaise === undefined;
  const balance = employee.stats.advanceBalancePaise ?? option?.advanceBalancePaise;
  const emi = employee.stats.advanceEmiPaise ?? option?.advanceEmiPaise ?? 0;

  // Without the figure (#53 failed, not loaded, or not listed) say nothing rather than "none".
  let line = '—';
  if (balance === 0) line = 'No advance running';
  else if (balance !== undefined) {
    const shownBalance = hidden ? MASKED : formatInr(balance);
    if (hidden) line = `${shownBalance} outstanding · ${MASKED} deducted each month`;
    else if (emi > 0) line = `${shownBalance} outstanding · ${formatInr(emi)} deducted each month`;
    else line = `${shownBalance} outstanding · no deduction set`;
  }

  return (
    <section className={styles.card} aria-label="Salary advance">
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Salary advance</h3>
        {canPayAdvance ? (
          <Button
            variant="secondary"
            icon="wallet"
            onClick={() => {
              onPayAdvance(employee.code);
            }}
          >
            Pay advance
          </Button>
        ) : null}
      </div>
      <p className={styles.line}>{line}</p>
    </section>
  );
}

const dash = (text: string) => (text.trim() === '' ? '—' : text);

function DetailsCard({ employee }: { employee: EmployeeDetail }): ReactElement {
  const { details, posLogin } = employee;
  let pos = 'No POS login';
  if (posLogin !== null) {
    pos = `${posLogin.cashierCode} · ${posLogin.role === 'manager' ? 'Manager' : 'Cashier'}${posLogin.active ? '' : ' · disabled'}`;
  }
  const tiles: [string, string][] = [
    ['Role / designation', employee.designation],
    ['Mobile', employee.mobile],
    ['Email', dash(details.email)],
    ['Shift', `${employee.shiftText} · weekly off ${details.weeklyOff}`],
    ['Address', dash(details.address)],
    ['Emergency contact', dash(details.emergencyContact)],
    ['ID proof', dash(details.idProofMasked)],
    [
      'Salary account',
      details.salaryAccountMasked === undefined ? '••••' : dash(details.salaryAccountMasked),
    ],
    ['POS login', pos],
    ['Leaves this month', `${String(details.leavesThisMonth)} days`],
  ];
  return (
    <section className={styles.card} aria-label="Employee details">
      <h3 className={styles.cardTitle}>Employee details</h3>
      <div className={styles.details}>
        {tiles.map(([label, value]) => (
          <Tile key={label} label={label} value={value} />
        ))}
      </div>
    </section>
  );
}

const KIND: Record<
  StaffPayment['kind'],
  { label: string; tone: 'success' | 'amber' | 'neutral' | 'info' }
> = {
  salary: { label: 'Salary', tone: 'success' },
  advance: { label: 'Advance', tone: 'amber' },
  recovery: { label: 'Recovery', tone: 'neutral' },
  bonus: { label: 'Bonus', tone: 'info' },
};
const MODE: Record<StaffPayment['mode'], string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank',
  deducted: 'Deducted',
};

function HistoryCard({ employee }: { employee: EmployeeDetail }): ReactElement {
  const titleId = useId();
  const dueOn = employee.salaryCard?.dueOn;
  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.cardTitle}>
        Salary payment history
      </h3>
      {employee.payments.length === 0 ? (
        <p className={styles.line}>
          {dueOn === undefined
            ? 'No payments yet.'
            : `No payments yet. First salary is due on ${formatDate(dueOn)}.`}
        </p>
      ) : (
        <div role="table" aria-labelledby={titleId} className={styles.history}>
          <div role="row" className={styles.histHead}>
            <span role="columnheader">Month</span>
            <span role="columnheader">Type</span>
            <span role="columnheader" className={styles.right}>
              Amount
            </span>
            <span role="columnheader">Paid on</span>
            <span role="columnheader">Mode</span>
            <span role="columnheader">Reference</span>
          </div>
          {employee.payments.map((p) => {
            const kind = KIND[p.kind];
            let amount = MASKED;
            if (p.amountPaise !== undefined) {
              amount =
                p.kind === 'recovery' ? `− ${formatInr(p.amountPaise)}` : formatInr(p.amountPaise);
            }
            return (
              <div key={p.code} role="row" className={styles.histRow}>
                <span role="cell">{formatPayMonth(p.payMonth)}</span>
                <span role="cell">
                  <StatusChip tone={kind.tone}>{kind.label}</StatusChip>
                </span>
                <span role="cell" className={styles.right}>
                  {amount}
                </span>
                <span role="cell">{formatDate(p.paidOn)}</span>
                <span role="cell">{MODE[p.mode]}</span>
                <span role="cell" className={styles.stack}>
                  <span className={styles.mono}>{p.reference === '' ? p.code : p.reference}</span>
                  {p.note === '' ? null : <span className={styles.histNote}>{p.note}</span>}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
