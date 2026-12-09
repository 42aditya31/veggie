import { formatInr } from '@vp/domain';
import { colors } from '@vp/ui-tokens';
import type { ReactElement } from 'react';

import { formatQty } from '@/shared/lib/format';
import { wastageReasonLabel } from '@/shared/lib/labels';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import { LockedValue, StackedBarChart } from '@/shared/ui';

import { useWastageReport } from '../api/queries';
import { LockedChart, ReportLayout, useRange } from '../components/ReportLayout';
import styles from '../components/Reports.module.css';
import { dayLabel, rangeDates, wastageKpis } from '../model/report-view';

const RANGE_TEXT = { today: 'today', '7d': 'last 7 days', month: 'this month' } as const;

/**
 * `/reports/wastage` (#41, 03 C.12). Costs are ‡: the server leaves them out for the Manager
 * (AB-OQ-12), and every place a cost would show gets the lock instead.
 */
export default function WastagePage(): ReactElement {
  const today = useBusinessDate();
  const [range, setRange] = useRange();
  const { from, to } = rangeDates(range, today);
  const report = useWastageReport(from, to);
  const r = report.data;
  const costs = r?.days.flatMap((d) => (d.costPaise === undefined ? [] : [d.costPaise]));
  const hasCosts = r !== undefined && costs?.length === r.days.length;
  return (
    <ReportLayout
      title="Wastage"
      range={range}
      onRange={setRange}
      query={{
        isError: report.isError,
        hasData: r !== undefined,
        error: report.error,
        refetch: () => void report.refetch(),
      }}
      kpis={r === undefined ? null : wastageKpis(r, range, today)}
      chartTitle="Wastage at cost by day"
      legend={[{ name: 'Wastage ₹', color: colors.danger }]}
      chart={
        r === undefined ? null : hasCosts ? (
          <StackedBarChart
            summary={`Wastage at cost by day, ${RANGE_TEXT[range]}, total ${formatInr(r.totals.costPaise ?? 0)}`}
            rowHeader="Day"
            height={180}
            format={formatInr}
            columns={r.days.map((d) => {
              const cost = d.costPaise ?? 0;
              return {
                label: dayLabel(d.date, today, range),
                total: formatInr(Math.round(cost / 100) * 100),
                segments: [
                  {
                    name: 'Wastage ₹',
                    value: cost,
                    color: d.date === today ? colors.accent : colors.danger,
                  },
                ],
              };
            })}
          />
        ) : (
          <LockedChart />
        )
      }
      table={
        r === undefined ? null : (
          <div className={styles.tableCard}>
            <div role="table" aria-label="Wastage">
              <div role="row" className={styles.headRow}>
                <span role="columnheader">Product</span>
                <span role="columnheader" className={styles.num}>
                  Quantity
                </span>
                <span role="columnheader">Main reason</span>
                <span role="columnheader" className={styles.num}>
                  Cost
                </span>
              </div>
              {r.products.length === 0 ? (
                <div role="row">
                  <span role="cell" className={styles.empty}>
                    No wastage in this period.
                  </span>
                </div>
              ) : (
                r.products.map((p) => (
                  <div key={p.productId} role="row" className={styles.row}>
                    <span role="cell">{p.name}</span>
                    <span role="cell" className={styles.num}>
                      {formatQty(p.qtyMilli, p.unit)}
                    </span>
                    <span role="cell">{wastageReasonLabel(p.mainReason)}</span>
                    <span role="cell" className={styles.num}>
                      {p.costPaise === undefined ? <LockedValue /> : formatInr(p.costPaise)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )
      }
    />
  );
}
