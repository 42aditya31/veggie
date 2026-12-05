import { type ReactElement, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';

import { useMeQuery } from '@/features/auth';
import { isApiError } from '@/shared/api';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import {
  Button,
  ChipGroup,
  EmptyState,
  ErrorState,
  SearchPill,
  Skeleton,
  toastBus,
} from '@/shared/ui';

import type { ProductsFilter } from '../api/keys';
import { useCategoriesQuery, useProductsQuery } from '../api/queries';
import { MarginsDrawer } from '../components/MarginsDrawer';
import { ProductDrawer } from '../components/ProductDrawer';
import styles from '../components/Products.module.css';
import { ProductRow } from '../components/ProductsTable';

const Filter = z.enum(['all', 'out_of_stock', 'not_tracked']).catch('all');
const ProductId = z.coerce.number().int().positive();
const CategoryParam = z.coerce.number().int().positive();
const SEARCH_DEBOUNCE_MS = 300;
/** `q` is capped by the contract (04 #14). */
const MAX_Q = 80;

/** `/products?filter=&q=&drawer={id|new|margins}&mcat=` (03 C.7). */
export default function ProductsPage(): ReactElement | null {
  const me = useMeQuery().data;
  if (me === undefined) return null;
  return <ProductsView permissions={me.permissions} />;
}

function ProductsView({ permissions }: { permissions: readonly string[] }): ReactElement {
  const [params, setParams] = useSearchParams();
  const filter = Filter.parse(params.get('filter') ?? 'all');
  const urlQ = params.get('q') ?? '';
  const [searchText, setSearchText] = useState(urlQ);
  const q = useDebouncedValue(searchText.trim().slice(0, MAX_Q), SEARCH_DEBOUNCE_MS);
  const drawer = params.get('drawer');
  const mcat = CategoryParam.safeParse(params.get('mcat') ?? undefined);

  const canPrice = permissions.includes('products:edit_pricing');
  const access = {
    canPrice,
    canStock: permissions.includes('stock:adjust'),
    canDelete: canPrice,
  };

  const update = (patch: Record<string, string | null>, replace = false) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace },
    );
  };

  useEffect(() => {
    if (q === urlQ) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (q === '') next.delete('q');
        else next.set('q', q);
        return next;
      },
      { replace: true },
    );
  }, [q, urlQ, setParams]);

  // Owner-only drawers reached by URL (03 C.7): margins → lock toast; new → dropped silently.
  const forbiddenDrawer = !canPrice && (drawer === 'margins' || drawer === 'new');
  useEffect(() => {
    if (!forbiddenDrawer) return;
    if (drawer === 'margins') {
      toastBus.show({ tone: 'lock', text: 'Only the owner can change margins' });
    }
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('drawer');
        next.delete('mcat');
        return next;
      },
      { replace: true },
    );
  }, [forbiddenDrawer, drawer, setParams]);

  const listFilter: ProductsFilter = { filter, ...(urlQ === '' ? {} : { q: urlQ }) };
  const list = useProductsQuery(listFilter);
  const categories = useCategoriesQuery();
  const categoryName = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
  const counts = list.data?.counts;

  const drawerHref = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('drawer', value);
    return `?${next.toString()}`;
  };
  const closeDrawer = () => {
    update({ drawer: null, mcat: null }, true);
  };

  const onUpdateMargins = () => {
    if (canPrice) update({ drawer: 'margins' });
    else toastBus.show({ tone: 'lock', text: 'Only the owner can change margins' });
  };

  let body: ReactElement;
  if (list.isError && !list.data) {
    body = (
      <ErrorState
        onRetry={() => void list.refetch()}
        requestId={isApiError(list.error) ? list.error.requestId : null}
      />
    );
  } else if (!list.data) {
    body = (
      <>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className={styles.skeletonRow} aria-hidden="true">
            <Skeleton width="40%" height={16} />
          </div>
        ))}
      </>
    );
  } else if (list.data.items.length === 0) {
    body = <EmptyState compact title="No products match." />;
  } else {
    body = (
      <>
        {list.data.items.map((product) => (
          <ProductRow
            key={product.id}
            product={product}
            category={categoryName.get(product.categoryId) ?? ''}
            href={drawerHref(String(product.id))}
          />
        ))}
      </>
    );
  }

  const productId = ProductId.safeParse(drawer ?? undefined);
  let overlay: ReactElement | null = null;
  if (!forbiddenDrawer && drawer === 'margins') {
    overlay = (
      <MarginsDrawer
        categories={categories.data ?? []}
        categoryId={mcat.success ? mcat.data : null}
        onCategory={(value) => {
          update({ mcat: value === null ? null : String(value) }, true);
        }}
        onClose={closeDrawer}
      />
    );
  } else if (!forbiddenDrawer && (drawer === 'new' || productId.success)) {
    overlay = (
      <ProductDrawer
        key={drawer}
        productId={productId.success ? productId.data : null}
        categories={categories.data ?? []}
        access={access}
        onClose={closeDrawer}
      />
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <SearchPill
          placeholder="Search products, Hindi names"
          value={searchText}
          onChange={setSearchText}
        />
        <ChipGroup
          label="Filter"
          value={filter}
          onChange={(value) => {
            update({ filter: value === 'all' ? null : value }, true);
          }}
          options={[
            { value: 'all', label: 'All', ...(counts ? { count: counts.all } : {}) },
            {
              value: 'out_of_stock',
              label: 'Out of stock',
              ...(counts ? { count: counts.outOfStock } : {}),
            },
            {
              value: 'not_tracked',
              label: 'Not tracked',
              ...(counts ? { count: counts.notTracked } : {}),
            },
          ]}
        />
        <span className={styles.spacer} />
        <Button variant="secondary" icon="percent" onClick={onUpdateMargins}>
          Update margins
        </Button>
        {canPrice ? (
          <Button
            icon="plus"
            onClick={() => {
              update({ drawer: 'new' });
            }}
          >
            Add product
          </Button>
        ) : null}
      </div>
      <div className={`${styles.tableCard} vp-thin`}>
        <div role="table" aria-label="Products" className={styles.table}>
          <div role="row" className={styles.headRow}>
            <span role="columnheader">Product</span>
            <span role="columnheader">Category</span>
            <span role="columnheader">Unit</span>
            <span role="columnheader" className={styles.right}>
              Cost
            </span>
            <span role="columnheader">Margin</span>
            <span role="columnheader" className={styles.right}>
              Selling price
            </span>
            <span role="columnheader" className={styles.right}>
              Stock
            </span>
            <span role="columnheader" aria-label="Open" />
          </div>
          {body}
        </div>
      </div>
      {overlay}
    </div>
  );
}
