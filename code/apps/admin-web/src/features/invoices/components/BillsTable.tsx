import type { BillRow } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import type { ReactElement, RefObject } from 'react';
import { Link } from 'react-router';

import { StatusChip } from '@/shared/ui';

import { billTimeLabel, billType, paymentLabel } from '../model/bill-view';
import styles from './Invoices.module.css';

const COLUMNS = ['Number', 'Type', 'Customer', 'Payment', 'Amount', 'Time'] as const;

/** The Invoices bill table (03 C.10): rows are links that open the bill in the preview. */
export function BillsTable({
  rows,
  selected,
  today,
  hrefOf,
  emptyText,
  sentinel,
}: {
  rows: readonly BillRow[];
  selected: string | null;
  today: string;
  hrefOf: (billNo: string) => string;
  emptyText: string;
  sentinel: RefObject<HTMLDivElement | null> | null;
}): ReactElement {
  return (
    <div className={styles.tableCard}>
      <div role="table" aria-label="Bills" className={styles.table}>
        <div role="row" className={styles.headRow}>
          {COLUMNS.map((c) => (
            <span
              key={c}
              role="columnheader"
              className={c === 'Amount' || c === 'Time' ? styles.num : undefined}
            >
              {c}
            </span>
          ))}
        </div>
        {rows.length === 0 ? (
          <div role="row">
            <span role="cell" className={styles.empty}>
              {emptyText}
            </span>
          </div>
        ) : (
          rows.map((r) => {
            const type = billType(r.status);
            const pay = paymentLabel(r.payments);
            const time = billTimeLabel(r, today);
            return (
              <div
                key={r.billNo}
                role="row"
                className={
                  r.billNo === selected ? `${styles.row} ${styles.rowSelected}` : styles.row
                }
              >
                <span role="cell">
                  <Link
                    to={hrefOf(r.billNo)}
                    className={styles.rowLink}
                    aria-current={r.billNo === selected ? 'true' : undefined}
                  >
                    {r.billNo}
                  </Link>
                </span>
                <span role="cell">
                  <StatusChip tone={type.tone}>{type.label}</StatusChip>
                </span>
                <span role="cell" className={styles.ellipsis}>
                  {r.customerName === '' ? 'Walk-in' : r.customerName}
                </span>
                <span role="cell" className={styles.pay}>
                  {pay.text}
                  {pay.refunds.map((x) => (
                    <span key={x} className={styles.refund}>
                      {x}
                    </span>
                  ))}
                </span>
                <span
                  role="cell"
                  className={
                    r.status === 'voided' ? `${styles.amount} ${styles.voided}` : styles.amount
                  }
                >
                  {formatInr(r.totalPaise)}
                </span>
                <span role="cell" className={styles.muted} title={time.title}>
                  {time.text}
                </span>
              </div>
            );
          })
        )}
      </div>
      {sentinel === null ? null : <div ref={sentinel} className={styles.sentinel} />}
    </div>
  );
}
