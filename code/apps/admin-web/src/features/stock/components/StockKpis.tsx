import type { StockOverviewResponse } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { type ReactElement } from 'react';

import { Skeleton, StatCard } from '@/shared/ui';

import styles from './Stock.module.css';

/** Hidden money (02 §7.1): never ₹0, never animated. */
const MASKED = '₹ ••••';

/** The four KPI cards (03 C.8). */
export function StockKpis({
  kpis,
}: {
  kpis: StockOverviewResponse['kpis'] | undefined;
}): ReactElement {
  if (kpis === undefined) {
    return (
      <div className={styles.kpis} aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} width="100%" height={104} />
        ))}
      </div>
    );
  }
  const { runningLow, wastageToday, mismatchCount } = kpis;
  return (
    <div className={styles.kpis}>
      <StatCard
        label="Stock value at cost"
        value={
          kpis.stockValueAtCostPaise === undefined ? MASKED : formatInr(kpis.stockValueAtCostPaise)
        }
        sub={`${String(kpis.trackedCount)} tracked items`}
      />
      <StatCard
        label="Running low"
        value={String(runningLow.count)}
        sub={runningLow.names.length > 0 ? runningLow.names.join(', ') : 'Nothing low'}
        tone={runningLow.count > 0 ? 'amber' : 'default'}
      />
      <StatCard
        label="Wastage today"
        value={
          wastageToday.costPaise === undefined
            ? MASKED
            : formatInr(wastageToday.costPaise, { decimals: 2 })
        }
        sub={`${String(wastageToday.entries)} entries at cost price`}
        tone="danger"
      />
      <StatCard
        label="Count mismatches"
        value={String(mismatchCount)}
        sub={mismatchCount > 0 ? 'Count & correct below' : 'All counts match'}
        tone={mismatchCount > 0 ? 'amber' : 'success'}
      />
    </div>
  );
}

export { MASKED };
