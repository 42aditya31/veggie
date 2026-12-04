import type { StockOverviewResponse } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement } from 'react';

import { productIcon } from '@/features/products';
import { formatQty } from '@/shared/lib/format';
import { Button, Skeleton } from '@/shared/ui';

import { isLow, levelPct } from '../model/level';
import styles from './Stock.module.css';

type Item = StockOverviewResponse['items'][number];

export const fullName = (name: string, nameHi: string) =>
  nameHi === '' ? name : `${name} (${nameHi})`;

/** Overview tab (03 C.8): tracked products, level bar, "Add stock". */
export function OverviewTab({
  items,
  canAdjust,
  onAdd,
}: {
  items: readonly Item[] | undefined;
  canAdjust: boolean;
  onAdd: (productId: number) => void;
}): ReactElement {
  let body: ReactElement;
  if (items === undefined) {
    body = (
      <>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={styles.skeletonRow} aria-hidden="true">
            <Skeleton width="40%" height={16} />
          </div>
        ))}
      </>
    );
  } else if (items.length === 0) {
    body = <p className={styles.empty}>No tracked products. Turn on stock tracking in Products.</p>;
  } else {
    body = (
      <>
        {items.map((item) => (
          <div key={item.productId} role="row" className={styles.row}>
            <span role="cell" className={styles.product}>
              <span className={styles.tile} aria-hidden="true">
                <Icon name={productIcon(item.icon)} />
              </span>
              {fullName(item.name, item.nameHi)}
            </span>
            <span role="cell" className={styles.qty}>
              {formatQty(item.onHandMilli, item.unit)}
            </span>
            <span role="cell" className={styles.track}>
              <span
                data-testid="level"
                className={`${styles.bar} ${isLow(item.onHandMilli) ? (styles.low ?? '') : ''}`}
                style={{ width: `${String(levelPct(item.onHandMilli, item.unit))}%` }}
              />
            </span>
            <span role="cell" className={styles.right}>
              {canAdjust ? (
                <Button
                  variant="tonal"
                  size={32}
                  onClick={() => {
                    onAdd(item.productId);
                  }}
                >
                  Add stock
                </Button>
              ) : null}
            </span>
          </div>
        ))}
      </>
    );
  }
  return (
    <div className={`${styles.card} ${styles.tableCard}`} role="table" aria-label="Stock levels">
      <div role="row" className={styles.headRow}>
        <span role="columnheader">Product</span>
        <span role="columnheader" className={styles.right}>
          Stock
        </span>
        <span role="columnheader">Level</span>
        <span role="columnheader" aria-label="Actions" />
      </div>
      {body}
    </div>
  );
}
