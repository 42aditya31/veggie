import { formatInr, unitLabel } from '@vp/domain';
import type { CatalogProduct } from '@vp/pos-contracts';
import { memo } from 'react';

import { isLowStock, stockLabel } from '../lib/stock-label';
import styles from './ProductTile.module.css';

interface ProductTileProps {
  product: CatalogProduct;
  /** The price changed moments ago. The grid keys tiles by `priceChangedAt`, so each change replays it. */
  flash: boolean;
  onTap: (product: CatalogProduct) => void;
}

/** A product tile (05 §C.3.5, POS v3 L51). Memoised: a cart change never re-renders it. */
export const ProductTile = memo(function ProductTile({
  product: p,
  flash,
  onTap,
}: ProductTileProps) {
  const stock = stockLabel(p.unit, p.onHandMilli);
  return (
    <button
      type="button"
      className={flash ? `${styles.tile} ${styles.flash}` : styles.tile}
      disabled={p.out}
      onClick={() => {
        onTap(p);
      }}
    >
      {p.favourite && <span className={styles.fav} aria-hidden />}
      <span className={styles.names}>
        <span className={styles.name}>{p.name}</span>
        {p.nameDev !== null && <span className={styles.local}>{p.nameDev}</span>}
      </span>
      <span className={styles.bottom}>
        <span className={styles.price}>
          {formatInr(p.pricePaise)}
          <span className={styles.unit}> / {unitLabel(p.unit)}</span>
        </span>
        {stock !== null && (
          <span
            className={
              p.onHandMilli !== null && isLowStock(p.onHandMilli) ? styles.stockLow : styles.stock
            }
          >
            {stock}
          </span>
        )}
      </span>
      {p.out && (
        <span className={styles.out} aria-label="Out of stock">
          OUT
        </span>
      )}
    </button>
  );
});
