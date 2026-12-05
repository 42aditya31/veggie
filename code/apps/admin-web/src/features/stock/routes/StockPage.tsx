import { type ReactElement, useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';

import { useMeQuery } from '@/features/auth';
import { useProductsQuery } from '@/features/products';
import { isApiError } from '@/shared/api';
import { useBusinessDate } from '@/shared/lib/use-business-date';
import { ErrorState, SegmentedControl } from '@/shared/ui';

import { useStockOverviewQuery } from '../api/queries';
import { AddStockModal } from '../components/AddStockModal';
import { MismatchesTab } from '../components/MismatchesTab';
import { OverviewTab } from '../components/OverviewTab';
import styles from '../components/Stock.module.css';
import { StockKpis } from '../components/StockKpis';
import { WastageTab } from '../components/WastageTab';

const Tab = z.enum(['overview', 'wastage', 'mismatches']).catch('overview');
type Tab = z.infer<typeof Tab>;
const ProductId = z.coerce.number().int().positive();

/** `/stock?tab=&add=` (03 C.8). */
export default function StockPage(): ReactElement | null {
  const me = useMeQuery().data;
  if (me === undefined) return null;
  return <StockView permissions={me.permissions} />;
}

function StockView({ permissions }: { permissions: readonly string[] }): ReactElement {
  const [params, setParams] = useSearchParams();
  const tab = Tab.parse(params.get('tab') ?? 'overview');
  const overview = useStockOverviewQuery();
  const products = useProductsQuery({ filter: 'all' }, tab === 'wastage');
  // A page left open overnight follows the new business day.
  const today = useBusinessDate();
  const canAdjust = permissions.includes('stock:adjust');
  const canSeeCost = permissions.includes('finance:view_cost_profit');

  const add = ProductId.safeParse(params.get('add') ?? undefined);
  const addItem = add.success
    ? overview.data?.items.find((i) => i.productId === add.data)
    : undefined;
  // `?add=` for an unknown product, or without stock:adjust, is dropped (ruling).
  const staleAdd =
    params.has('add') && (!canAdjust || (overview.data !== undefined && addItem === undefined));
  useEffect(() => {
    if (!staleAdd) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('add');
        return next;
      },
      { replace: true },
    );
  }, [staleAdd, setParams]);

  const setParam = (key: string, value: string | null, replace: boolean) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace },
    );
  };

  const mismatchCount = overview.data?.kpis.mismatchCount ?? 0;
  let body: ReactElement;
  if (tab === 'overview') {
    body =
      overview.isError && !overview.data ? (
        <ErrorState
          onRetry={() => void overview.refetch()}
          requestId={isApiError(overview.error) ? overview.error.requestId : null}
        />
      ) : (
        <OverviewTab
          items={overview.data?.items}
          canAdjust={canAdjust}
          onAdd={(productId) => {
            setParam('add', String(productId), false);
          }}
        />
      );
  } else if (tab === 'wastage') {
    body = (
      <WastageTab
        products={products.data?.items}
        today={today}
        canSeeCost={canSeeCost}
        canAdjust={canAdjust}
      />
    );
  } else {
    body = <MismatchesTab canAdjust={canAdjust} />;
  }

  return (
    <div className={styles.page}>
      <StockKpis kpis={overview.data?.kpis} />
      <SegmentedControl<Tab>
        label="Stock sections"
        width={420}
        value={tab}
        onChange={(value) => {
          setParam('tab', value === 'overview' ? null : value, true);
        }}
        options={[
          { value: 'overview', label: 'Overview', controls: 'stock-panel' },
          { value: 'wastage', label: 'Wastage', controls: 'stock-panel' },
          {
            value: 'mismatches',
            label: mismatchCount > 0 ? `Mismatches · ${String(mismatchCount)}` : 'Mismatches',
            controls: 'stock-panel',
          },
        ]}
      />
      <div id="stock-panel" role="tabpanel">
        {body}
      </div>
      {addItem && canAdjust ? (
        <AddStockModal
          key={addItem.productId}
          item={addItem}
          onClose={() => {
            setParam('add', null, true);
          }}
        />
      ) : null}
    </div>
  );
}
