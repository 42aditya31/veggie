import type { EmployeesResponse } from '@vp/admin-contracts';
import { formatDate, formatPayMonth } from '@vp/domain';
import { type ReactElement } from 'react';

import { Skeleton, StatCard } from '@/shared/ui';

import styles from './Employees.module.css';
import { money } from './masked';

/** KPI row (03 C.13, #42 `summary`). */
export function EmployeesKpis({
  summary,
}: {
  summary: EmployeesResponse['summary'] | undefined;
}): ReactElement {
  if (summary === undefined) {
    return (
      <div className={styles.kpis} aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} width="100%" height={104} />
        ))}
      </div>
    );
  }
  const period = summary.payPeriod;
  let stillTone: 'default' | 'danger' | 'success' = 'default';
  if (summary.stillToPayPaise !== undefined) {
    stillTone = summary.stillToPayPaise > 0 ? 'danger' : 'success';
  }
  return (
    <div className={styles.kpis}>
      <StatCard
        label="Active staff"
        value={String(summary.activeCount)}
        sub={`${String(summary.inactiveCount)} inactive · ${String(summary.withPosLogin)} with POS login`}
      />
      <StatCard
        label="Monthly payroll"
        value={money(summary.monthlyPayrollPaise)}
        sub="fixed salaries before deductions"
      />
      {period === null ? (
        <StatCard label="Paid" value="—" sub="No pay month open" />
      ) : (
        <StatCard
          label={`Paid · ${formatPayMonth(period.month)}`}
          value={`${String(summary.paidCount)} of ${String(summary.activeCount)}`}
          sub={`salary due by ${formatDate(period.dueOn)}`}
          tone="success"
        />
      )}
      <StatCard
        label="Still to pay"
        value={money(summary.stillToPayPaise)}
        sub={`${String(summary.stillToPayCount)} people · partial or pending`}
        tone={stillTone}
      />
    </div>
  );
}
