import { formatInr } from '@vp/domain';
import { colors } from '@vp/ui-tokens';
import type { ReactElement } from 'react';

import { useBusinessDate } from '@/shared/lib/use-business-date';
import { StackedBarChart } from '@/shared/ui';

import { useDailySalesReport } from '../api/queries';
import { ReportLayout, useRange } from '../components/ReportLayout';
import styles from '../components/Reports.module.css';
import { barLabel, dailyKpis, dayLabel, rangeDates } from '../model/report-view';

const RANGE_TEXT = { today: 'today', '7d': 'last 7 days', month: 'this month' } as const;

/** `/reports/daily-sales` (#39, 03 C.12). */
export default function DailySalesPage(): ReactElement {
  const today = useBusinessDate();
  const [range, setRange] = useRange();
  const { from, to } = rangeDates(range, today);
  const report = useDailySalesReport(from, to);
  const r = report.data;
  const best = r?.bestDay ?? null;
  return (
    <ReportLayout
      title="Daily sales"
      range={range}
      onRange={setRange}
      query={{
        isError: report.isError,
        hasData: r !== undefined,
        error: report.error,
        refetch: () => void report.refetch(),
      }}
      kpis={r === undefined ? null : dailyKpis(r, range, today)}
      chartTitle="Sales by day"
      legend={[
        { name: 'Sales', color: colors.primary },
        { name: 'Today (live)', color: colors.accent },
      ]}
      chart={
        r === undefined ? null : (
          <StackedBarChart
            summary={`Sales by day, ${RANGE_TEXT[range]}${best === null ? '' : `, highest ${dayLabel(best.date, today, '7d')} ${formatInr(best.salesPaise)}`}`}
            rowHeader="Day"
            height={180}
            format={formatInr}
            columns={r.days.map((d) => ({
              label: dayLabel(d.date, today, range),
              total: barLabel(d.salesPaise),
              segments: [
                {
                  name: 'Sales',
                  value: d.salesPaise,
                  color: d.date === today ? colors.accent : colors.primary,
                },
              ],
            }))}
          />
        )
      }
      table={
        r === undefined ? null : (
          <div className={styles.tableCard}>
            <div role="table" aria-label="Daily sales">
              <div role="row" className={styles.headRow}>
                <span role="columnheader">Day</span>
                <span role="columnheader" className={styles.num}>
                  Bills
                </span>
                <span role="columnheader" className={styles.num}>
                  Sales
                </span>
                <span role="columnheader" className={styles.num}>
                  Average bill
                </span>
              </div>
              {r.totals.bills === 0 ? (
                <div role="row">
                  <span role="cell" className={styles.empty}>
                    No bills in this period.
                  </span>
                </div>
              ) : (
                <>
                  {r.days.map((d) => (
                    <div key={d.date} role="row" className={styles.row}>
                      <span role="cell">{dayLabel(d.date, today, range)}</span>
                      <span role="cell" className={styles.num}>
                        {d.bills}
                      </span>
                      <span role="cell" className={styles.num}>
                        {formatInr(d.salesPaise)}
                      </span>
                      <span role="cell" className={styles.num}>
                        {d.averageBillPaise === null ? '—' : formatInr(d.averageBillPaise)}
                      </span>
                    </div>
                  ))}
                  <div role="row" className={styles.totalRow}>
                    <span role="cell">Total</span>
                    <span role="cell" className={styles.num}>
                      {r.totals.bills}
                    </span>
                    <span role="cell" className={styles.num}>
                      {formatInr(r.totals.salesPaise)}
                    </span>
                    <span role="cell" className={styles.num}>
                      {r.totals.averageBillPaise === null
                        ? '—'
                        : formatInr(r.totals.averageBillPaise)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        )
      }
    />
  );
}
