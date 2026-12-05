import type { EmployeeRow } from '@vp/admin-contracts';
import { formatDate } from '@vp/domain';
import { type ReactElement } from 'react';
import { Link } from 'react-router';

import { Avatar, StatusChip } from '@/shared/ui';

import { PAY_STATUS, paySub, tenureLabel } from '../model/payroll';
import styles from './Employees.module.css';
import { money } from './masked';

/** One employee row (03 C.13): the name link covers the row and opens the drawer. */
export function EmployeeTableRow({
  row,
  href,
  dueOn,
  today,
}: {
  row: EmployeeRow;
  href: string;
  dueOn: string | null;
  today: string;
}): ReactElement {
  const status = PAY_STATUS[row.pay.status];
  const sub = paySub(row.pay, dueOn, today);
  return (
    <div role="row" className={styles.row}>
      <span role="cell" className={styles.person}>
        <Avatar name={row.name} size={40} />
        <span className={styles.names}>
          <Link to={href} className={styles.nameLink}>
            {row.name}
          </Link>
          <span className={styles.codeLine}>
            <span className={styles.code}>{row.code}</span>
            {row.posLogin === null ? null : (
              <span className={styles.pill}>POS {row.posLogin.cashierCode}</span>
            )}
          </span>
        </span>
      </span>
      <span role="cell" className={styles.stack}>
        <span>{row.designation}</span>
        <span className={styles.sub}>{row.shiftText}</span>
      </span>
      <span role="cell" className={styles.stack}>
        <span>{formatDate(row.joinedOn)}</span>
        <span className={styles.sub}>{tenureLabel(row.joinedOn, today)}</span>
      </span>
      <span role="cell">{money(row.monthlySalaryPaise)}</span>
      <span role="cell">{row.mobile}</span>
      <span role="cell" className={styles.stack}>
        <span>
          <StatusChip tone={status.tone}>{status.label}</StatusChip>
        </span>
        {sub === null ? null : <span className={styles.sub}>{sub}</span>}
      </span>
    </div>
  );
}
