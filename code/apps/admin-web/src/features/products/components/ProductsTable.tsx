import type { ProductDto } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement } from 'react';
import { Link } from 'react-router';

import { formatQty, unitLabel } from '@/shared/lib/format';
import { LockedValue } from '@/shared/ui';

import { productPhotoUrl } from '../api/photos';
import { productIcon } from './product-icon';
import styles from './Products.module.css';

/** "Stock" cell (03 C.7): tracked quantity or Available / Out of stock; red when out, amber ≤ 3. */
function StockCell({ product }: { product: ProductDto }): ReactElement {
  if (!product.trackStock) {
    return product.available ? (
      <span>Available</span>
    ) : (
      <span className={styles.danger}>Out of stock</span>
    );
  }
  const onHand = product.onHandMilli ?? 0;
  let tone = '';
  if (onHand <= 0) tone = styles.danger ?? '';
  else if (onHand <= 3_000) tone = styles.amber ?? '';
  return <span className={tone}>{formatQty(onHand, product.unit)}</span>;
}

export function ProductRow({
  product,
  category,
  href,
}: {
  product: ProductDto;
  category: string;
  href: string;
}): ReactElement {
  return (
    <div role="row" className={styles.row}>
      <span role="cell" className={styles.product}>
        <span className={styles.tile} aria-hidden="true">
          {/* The main photo replaces the icon (spec 16 §4.5). */}
          {product.photos[0] === undefined ? (
            <Icon name={productIcon(product.icon)} />
          ) : (
            <img
              className={styles.tileImage}
              src={productPhotoUrl(product.photos[0].thumbFileId)}
              alt=""
              loading="lazy"
            />
          )}
        </span>
        <span className={styles.names}>
          <Link to={href} className={styles.nameLink}>
            {product.name}
          </Link>
          {product.nameDev === '' ? null : (
            <span className={styles.local}>
              {product.nameDev} · {product.nameHi}
            </span>
          )}
        </span>
      </span>
      <span role="cell" className={styles.muted}>
        {category}
      </span>
      <span role="cell" className={styles.muted}>
        {unitLabel(product.unit)}
      </span>
      <span role="cell" className={styles.cost}>
        {product.costPaise === undefined ? (
          <LockedValue />
        ) : (
          formatInr(product.costPaise, { decimals: 2 })
        )}
      </span>
      <span role="cell">
        <span className={styles.marginChip}>
          {product.marginPct === undefined ? <LockedValue /> : `${String(product.marginPct)}%`}
        </span>
      </span>
      <span role="cell" className={styles.price}>
        {formatInr(product.pricePaise)}
      </span>
      <span role="cell" className={styles.stock}>
        <StockCell product={product} />
      </span>
      <span role="cell" className={styles.chevron} aria-hidden="true">
        <Icon name="chevronRight" />
      </span>
    </div>
  );
}
