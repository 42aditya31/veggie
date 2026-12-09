import { formatInr } from '@vp/domain';
import { chart } from '@vp/ui-tokens';
import type { ReactElement } from 'react';

import { useBusinessDate } from '@/shared/lib/use-business-date';
import { StackedBarChart } from '@/shared/ui';

import { usePaymentModesReport } from '../api/queries';
import { ReportLayout, useRange } from '../components/ReportLayout';
import styles from '../components/Reports.module.css';
import { barLabel, dayLabel, paymentKpis, rangeDates } from '../model/report-view';

const RANGE_TEXT = { today: 'today', '7d': 'last 7 days', month: 'this month' } as const;

/** `/reports/payment-modes` (#40, 03 C.12). */
export default function PaymentModesPage(): ReactElement {
  const today = useBusinessDate();
  const [range, setRange] = useRange();
  const { from, to } = rangeDates(range, today);
  const report = usePaymentModesReport(from, to);
  const r = report.data;
  const nothing = r !== undefined && r.totals.cashPaise + r.totals.upiPaise === 0;
  return (
    <ReportLayout
      title="Payment modes"
      range={range}
      onRange={setRange}
      query={{
        isError: report.isError,
        hasData: r !== undefined,
        error: report.error,
        refetch: () => void report.refetch(),
      }}
      kpis={r === undefined ? null : paymentKpis(r)}
      chartTitle="Cash vs UPI"
      legend={[
        { name: 'Cash', color: chart.cash },
        { name: 'UPI', color: chart.upi },
      ]}
      chart={
        r === undefined ? null : (
          <StackedBarChart
            summary={`Cash vs UPI by day, ${RANGE_TEXT[range]}: cash ${formatInr(r.totals.cashPaise)}, UPI ${formatInr(r.totals.upiPaise)}`}
            rowHeader="Day"
            height={180}
            format={formatInr}
            columns={r.days.map((d) => ({
              label: dayLabel(d.date, today, range),
              total: barLabel(d.cashPaise + d.upiPaise),
              segments: [
                { name: 'Cash', value: d.cashPaise, color: chart.cash },
                { name: 'UPI', value: d.upiPaise, color: chart.upi },
              ],
            }))}
          />
        )
      }
      table={
        r === undefined ? null : (
          <div className={styles.tableCard}>
            <div role="table" aria-label="Payment modes">
              <div role="row" className={styles.headRow}>
                <span role="columnheader">Day</span>
                <span role="columnheader" className={styles.num}>
                  Cash
                </span>
                <span role="columnheader" className={styles.num}>
                  UPI
                </span>
                <span role="columnheader" className={styles.num}>
                  UPI share
                </span>
              </div>
              {nothing ? (
                <div role="row">
                  <span role="cell" className={styles.empty}>
                    No bills in this period.
                  </span>
                </div>
              ) : (
                r.days.map((d) => (
                  <div key={d.date} role="row" className={styles.row}>
                    <span role="cell">{dayLabel(d.date, today, range)}</span>
                    <span role="cell" className={styles.num}>
                      {formatInr(d.cashPaise)}
                    </span>
                    <span role="cell" className={styles.num}>
                      {formatInr(d.upiPaise)}
                    </span>
                    <span role="cell" className={styles.num}>
                      {d.upiSharePct === null ? '—' : `${String(d.upiSharePct)}%`}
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
