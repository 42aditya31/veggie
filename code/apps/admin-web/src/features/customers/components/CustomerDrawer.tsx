import { formatDate, formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';
import { Link } from 'react-router';

import { isApiError, useIdempotencyKey } from '@/shared/api';
import { parseAmountInput } from '@/shared/lib/format';
import { useNow } from '@/shared/lib/use-now';
import { Button, Drawer, ErrorState, initials, Skeleton, TextField, toastBus } from '@/shared/ui';

import { useReceiveUdhaar } from '../api/mutations';
import { useCustomerBillsQuery, useCustomerLedgerQuery, useCustomerQuery } from '../api/queries';
import {
  billLine,
  confirmLabel,
  headerSub,
  ledgerAmount,
  limitLine,
  QUICK_AMOUNTS,
  receivedPaise,
  statTiles,
} from '../model/customer-view';
import styles from './Customers.module.css';

/** The customer drawer (03 C.9): header, stats, the udhaar card with its ledger, bill history. */
export function CustomerDrawer({
  id,
  canReceive,
  onClose,
}: {
  id: number;
  canReceive: boolean;
  onClose: () => void;
}): ReactElement {
  const customer = useCustomerQuery(id);
  const c = customer.data;

  let body: ReactElement;
  if (customer.isError && isApiError(customer.error) && customer.error.code === 'NOT_FOUND') {
    body = <p className={styles.historyNote}>Not found.</p>;
  } else if (customer.isError && c === undefined) {
    body = (
      <ErrorState
        onRetry={() => void customer.refetch()}
        requestId={isApiError(customer.error) ? customer.error.requestId : null}
      />
    );
  } else if (c === undefined) {
    body = <Skeleton width="100%" height={320} />;
  } else {
    body = (
      <div className={styles.drawerBody}>
        <div className={styles.stats}>
          {statTiles(c.stats).map((s) => (
            <div key={s.label} className={styles.stat}>
              <span className={styles.statLabel}>{s.label}</span>
              <span className={styles.statValue}>{s.value}</span>
            </div>
          ))}
        </div>
        {c.hasLedger ? <UdhaarCard id={id} canReceive={canReceive} /> : null}
        <BillHistory id={id} />
      </div>
    );
  }

  return (
    <Drawer
      title={c?.name ?? 'Customer'}
      sub={c === undefined ? undefined : headerSub(c.mobile, c.pincode)}
      leading={
        c === undefined ? undefined : (
          <span className={styles.avatarLarge} aria-hidden="true">
            {initials(c.name)}
          </span>
        )
      }
      width={560}
      onClose={onClose}
    >
      {body}
    </Drawer>
  );
}

function UdhaarCard({ id, canReceive }: { id: number; canReceive: boolean }): ReactElement {
  const ledger = useCustomerLedgerQuery(id, true);
  const receive = useReceiveUdhaar();
  const idem = useIdempotencyKey();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');

  if (ledger.isError && ledger.data === undefined) {
    return (
      <div className={styles.udhaar}>
        <ErrorState
          onRetry={() => void ledger.refetch()}
          requestId={isApiError(ledger.error) ? ledger.error.requestId : null}
        />
      </div>
    );
  }
  if (ledger.data === undefined) return <Skeleton width="100%" height={200} />;
  const l = ledger.data;
  const limit = limitLine(l.limitPaise, l.duePaise);
  const amount = parseAmountInput(text);

  const onConfirm = () => {
    if (receive.isPending) return;
    if (amount === null) {
      toastBus.show({ tone: 'alert', text: 'Enter an amount' });
      return;
    }
    const sent = receivedPaise(amount, l.duePaise);
    receive.mutate(
      { id, amountPaise: sent, key: idem.keyFor({ id, sent }) },
      {
        onSuccess: (r) => {
          idem.reset();
          setOpen(false);
          setText('');
          toastBus.show({
            tone: 'success',
            text: `${formatInr(r.receipt.amountPaise)} received · receipt ${r.receipt.code}`,
          });
        },
        onError: (error) => {
          if (!isApiError(error)) return;
          if (error.code === 'UDHAAR_AMOUNT_INVALID') {
            toastBus.show({ tone: 'alert', text: 'Enter an amount' });
          } else if (error.status < 500 && error.code !== 'NETWORK') {
            toastBus.show({ tone: 'error', text: error.message });
          }
        },
      },
    );
  };

  return (
    <section className={styles.udhaar} aria-label="Udhaar">
      <div className={styles.udhaarHead}>
        <div className={styles.udhaarTop}>
          <span className={styles.udhaarTitle}>
            <span className={styles.udhaarIcon} aria-hidden="true">
              <Icon name="udhaar" />
            </span>
            Udhaar due
          </span>
          <span className={styles.limit}>{limit.text}</span>
        </div>
        <span className={styles.dueBig}>{formatInr(l.duePaise)}</span>
        {limit.percent === null ? null : (
          <span className={styles.track} aria-hidden="true">
            <span className={styles.fill} style={{ width: `${String(limit.percent)}%` }} />
          </span>
        )}
      </div>
      <div role="table" aria-label="Udhaar ledger">
        {l.items.map((e) => {
          const a = ledgerAmount(e.amountPaise);
          return (
            <div key={e.id} role="row" className={styles.ledgerRow}>
              <span role="cell" className={styles.muted}>
                {formatDate(e.businessDate)}
              </span>
              <span role="cell">{e.description}</span>
              <span role="cell" className={a.tone === 'amber' ? styles.plus : styles.minus}>
                {a.text}
              </span>
              <span role="cell" className={styles.balance}>
                {formatInr(e.runningBalancePaise)}
              </span>
            </div>
          );
        })}
      </div>
      {canReceive ? (
        <div className={styles.receive}>
          {l.duePaise === 0 ? (
            <span className={styles.nothingDue}>Nothing due</span>
          ) : (
            <>
              {open ? (
                <>
                  <TextField
                    label="Amount received"
                    hideLabel
                    affix="₹"
                    inputMode="decimal"
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                    }}
                  />
                  <div className={styles.quick}>
                    {QUICK_AMOUNTS.map((q) => (
                      <Button
                        key={q}
                        variant="secondary"
                        size={32}
                        onClick={() => {
                          setText(String(q / 100));
                        }}
                      >
                        {formatInr(q)}
                      </Button>
                    ))}
                    <Button
                      variant="secondary"
                      size={32}
                      onClick={() => {
                        setText(String(l.duePaise / 100));
                      }}
                    >
                      Full
                    </Button>
                  </div>
                </>
              ) : null}
              <Button
                size={44}
                loading={receive.isPending}
                onClick={() => {
                  if (!open) setOpen(true);
                  else onConfirm();
                }}
              >
                {open ? confirmLabel(amount, l.duePaise) : 'Receive payment'}
              </Button>
              {open ? (
                <Button
                  variant="ghost"
                  size={40}
                  onClick={() => {
                    setOpen(false);
                    setText('');
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

function BillHistory({ id }: { id: number }): ReactElement {
  const bills = useCustomerBillsQuery(id);
  const now = useNow();
  const rows = bills.data?.pages.flatMap((p) => p.items) ?? [];
  let list: ReactElement;
  if (bills.isError && bills.data === undefined) {
    list = (
      <ErrorState
        onRetry={() => void bills.refetch()}
        requestId={isApiError(bills.error) ? bills.error.requestId : null}
      />
    );
  } else if (bills.data === undefined) {
    list = <Skeleton width="100%" height={120} />;
  } else if (rows.length === 0) {
    list = <p className={styles.historyNote}>No bills yet.</p>;
  } else {
    list = (
      <>
        {rows.map((b) => {
          const line = billLine(b, now);
          return (
            <Link
              key={b.billNo}
              to={`/invoices?bill=${encodeURIComponent(b.billNo)}`}
              className={styles.billRow}
            >
              <span className={styles.billIcon} aria-hidden="true">
                <Icon name="receipt" />
              </span>
              <span className={styles.billText}>
                <span className={styles.billTitle}>{line.title}</span>
                <span className={styles.billSub}>{line.sub}</span>
              </span>
              <span className={styles.billAmount}>{line.amount}</span>
            </Link>
          );
        })}
      </>
    );
  }
  return (
    <section aria-label="Bill history" className={styles.drawerBody}>
      <span className={styles.sectionTitle}>Bill history</span>
      <div className={styles.history}>{list}</div>
      {bills.hasNextPage ? (
        <Button
          variant="secondary"
          size={40}
          loading={bills.isFetchingNextPage}
          onClick={() => void bills.fetchNextPage()}
        >
          Show more
        </Button>
      ) : null}
    </section>
  );
}
