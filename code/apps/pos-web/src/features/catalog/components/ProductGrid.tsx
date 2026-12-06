import type { CatalogProduct } from '@vp/pos-contracts';
import { useDeferredValue } from 'react';

import { isApiError } from '@/shared/api/api-error';

import { useCatalog } from '../api/use-catalog';
import { shouldFlash } from '../lib/price-flash';
import { visibleProducts } from '../lib/search';
import { useCatalogView } from '../stores/catalog-view-store';
import styles from './ProductGrid.module.css';
import { ProductTile } from './ProductTile';

/**
 * The 5-column tile grid with its loading, error and empty states (05 §C.3.2–C.3.5). The price
 * flash is judged on the catalogue's own `serverTime` (the moment 05 §C.3.5's clock offset
 * measures), and tiles are keyed by `priceChangedAt`, so each new change replays the flash.
 */
export function ProductGrid({ onTap }: { onTap: (product: CatalogProduct) => void }) {
  const catalog = useCatalog();
  const tab = useCatalogView((s) => s.tab);
  // Typing never waits on rendering (05 §B.13.2).
  const search = useDeferredValue(useCatalogView((s) => s.search));

  if (catalog.data === undefined) {
    if (catalog.isError) {
      return (
        <div className={styles.center}>
          <div className={styles.error} role="alert">
            <span>Something went wrong. Try again.</span>
            <button type="button" className={styles.retry} onClick={() => void catalog.refetch()}>
              Try again
            </button>
            {isApiError(catalog.error) && catalog.error.requestId !== null && (
              <span className={styles.details}>Request {catalog.error.requestId}</span>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className={styles.grid} aria-busy="true">
        {Array.from({ length: 15 }, (_, i) => (
          <span key={i} className={styles.placeholder} />
        ))}
      </div>
    );
  }

  const products = visibleProducts(catalog.data.index, { tab, search });
  const serverNow = Date.parse(catalog.data.serverTime);
  return (
    <div className={styles.grid}>
      {products.length === 0 && (
        <div className={styles.empty}>
          {search.trim() === '' ? 'No products here yet.' : `No product matches “${search}”.`}
        </div>
      )}
      {products.map((p) => (
        <ProductTile
          key={`${String(p.id)}:${p.priceChangedAt ?? ''}`}
          product={p}
          flash={shouldFlash(p.priceChangedAt, serverNow, 0)}
          onTap={onTap}
        />
      ))}
    </div>
  );
}
