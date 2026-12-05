import type { CategoriesResponse } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { z } from 'zod';

import { isApiError } from '@/shared/api';
import { unitLabel } from '@/shared/lib/format';
import { Button, ChipGroup, Drawer, Skeleton, TextField, toastBus } from '@/shared/ui';

import { useSaveMargins } from '../api/mutations';
import { useProductsQuery } from '../api/queries';
import { changedMargins, type MarginDrafts, marginRow, marginsStatus } from '../model/margins';
import { acceptMarginText, parseMarginInput } from '../model/product-form';
import { productIcon } from './product-icon';
import styles from './Products.module.css';

type Category = CategoriesResponse['items'][number];
const ProductDetails = z.object({ productId: z.number().int() });

interface MarginsDrawerProps {
  categories: readonly Category[];
  /** `mcat`: the category chip, null for "All products". */
  categoryId: number | null;
  onCategory: (categoryId: number | null) => void;
  onClose: () => void;
}

/** "Update margins" (03 C.7, Owner): drafts per product from `GET /products?filter=all`. */
export function MarginsDrawer({
  categories,
  categoryId,
  onCategory,
  onClose,
}: MarginsDrawerProps): ReactElement {
  const list = useProductsQuery({ filter: 'all' });
  const save = useSaveMargins();
  const [drafts, setDrafts] = useState<MarginDrafts>({});
  const [bulk, setBulk] = useState('');
  const [rowError, setRowError] = useState<{ productId: number; message: string } | null>(null);
  const inputs = useRef(new Map<number, HTMLInputElement>());

  // A refused row is brought into view: focus moves to its margin (focusing scrolls it in) once
  // the row is rendered — after the chip switch to "All products" when it was hidden.
  const focusPending = useRef<number | null>(null);
  useEffect(() => {
    const id = focusPending.current;
    const input = id === null ? undefined : inputs.current.get(id);
    if (input === undefined) return;
    focusPending.current = null;
    input.focus();
  });

  const rows = list.data?.items ?? [];
  const shown = categoryId === null ? rows : rows.filter((r) => r.categoryId === categoryId);
  const status = marginsStatus(rows, drafts);
  const changes = changedMargins(rows, drafts);
  const blanks = rows.some((r) => marginRow(r, drafts).marginPct === null);
  const categoryName = categories.find((c) => c.id === categoryId)?.name;

  const setDraft = (productId: number, text: string) => {
    setDrafts((current) => ({ ...current, [productId]: text }));
    if (rowError?.productId === productId) setRowError(null);
  };

  const onApply = () => {
    if (parseMarginInput(bulk) === null) {
      toastBus.show({ tone: 'alert', text: 'Type a margin first' });
      return;
    }
    setDrafts((current) => ({
      ...current,
      ...Object.fromEntries(shown.map((r) => [r.id, bulk])),
    }));
    toastBus.show({
      text: `Applied to ${String(shown.length)} products · review and save`,
    });
  };

  const onSave = () => {
    if (blanks) {
      toastBus.show({ tone: 'alert', text: 'Fill a margin for every product' });
      return;
    }
    if (changes.length === 0) {
      onClose();
      return;
    }
    void save.mutateAsync({ items: changes }).then(
      () => {
        toastBus.show({
          text: `Margins saved for ${String(changes.length)} products · prices updated`,
        });
        onClose();
      },
      (error: unknown) => {
        if (!isApiError(error)) return;
        const details = ProductDetails.safeParse(error.details);
        if (error.code === 'PRICE_ABOVE_MRP' && details.success) {
          const refused = rows.find((r) => r.id === details.data.productId);
          // The refused row may sit in another category chip: show every product.
          if (refused && !shown.includes(refused)) onCategory(null);
          focusPending.current = details.data.productId;
          setRowError({ productId: details.data.productId, message: error.message });
          toastBus.show({ tone: 'alert', text: error.message });
        } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
          toastBus.show({ tone: 'error', text: error.message });
        }
      },
    );
  };

  return (
    <Drawer
      title="Update margins"
      sub="Set once. When you enter today's cost, the selling price follows this margin."
      icon="percent"
      width={860}
      onClose={onClose}
      header={
        <ChipGroup<number | null>
          label="Category"
          value={categoryId}
          onChange={onCategory}
          options={[
            { value: null, label: 'All products' },
            ...categories.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
      }
      footer={
        <>
          <span className={styles.status} role="status">
            {status}
          </span>
          <span className={styles.spacer} />
          <Button variant="secondary" size={44} onClick={onClose}>
            Cancel
          </Button>
          <Button
            size={44}
            loading={save.isPending}
            className={changes.length > 0 && !blanks ? undefined : styles.notReady}
            onClick={onSave}
          >
            Save margins
          </Button>
        </>
      }
    >
      <div className={styles.marginsBody}>
        <div className={styles.bulk}>
          <span className={styles.bulkText}>
            <span className={styles.bulkTitle}>
              Same margin for {categoryName?.toLowerCase() ?? 'all products'}
            </span>
            <span className={styles.bulkHelp}>
              Type a margin, then apply. You can still change single items below.
            </span>
          </span>
          <TextField
            className={styles.bulkField}
            label="Margin"
            suffix="%"
            inputMode="numeric"
            autoComplete="off"
            value={bulk}
            onChange={(event) => {
              const next = acceptMarginText(event.target.value);
              if (next !== null) setBulk(next);
            }}
          />
          <Button onClick={onApply}>Apply to {shown.length} products</Button>
        </div>
        <div className={`${styles.marginsTable} vp-thin`} role="table" aria-label="Margins">
          <div role="row" className={styles.mHead}>
            <span role="columnheader">Product</span>
            <span role="columnheader" className={styles.right}>
              Cost
            </span>
            <span role="columnheader">Margin %</span>
            <span role="columnheader" className={styles.right}>
              Selling price
            </span>
          </div>
          {list.data
            ? shown.map((row) => {
                const state = marginRow(row, drafts);
                const error = rowError?.productId === row.id ? rowError.message : null;
                const unit = unitLabel(row.unit);
                let sub = <span className={styles.mSub}>fill the margin</span>;
                if (error !== null) sub = <span className={styles.mSubDanger}>{error}</span>;
                else if (state.earnPaise !== null) {
                  sub = (
                    <span className={styles.mSub}>
                      earns {formatInr(state.earnPaise, { decimals: 2 })} / {unit}
                    </span>
                  );
                }
                return (
                  <div
                    key={row.id}
                    role="row"
                    className={styles.mRow}
                    data-changed={state.changed}
                    data-error={error !== null}
                  >
                    <span role="cell" className={styles.product}>
                      <span className={`${styles.tile} ${styles.mTile}`} aria-hidden="true">
                        <Icon name={productIcon(row.icon)} />
                      </span>
                      <span className={styles.names}>
                        <span className={styles.mName}>{row.name}</span>
                        {sub}
                      </span>
                    </span>
                    <span role="cell" className={styles.mCost}>
                      {row.costPaise === undefined
                        ? '—'
                        : formatInr(row.costPaise, { decimals: 2 })}
                    </span>
                    <span role="cell">
                      <label
                        className={styles.mInput}
                        data-changed={state.changed}
                        data-error={error !== null}
                      >
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          ref={(el) => {
                            if (el) inputs.current.set(row.id, el);
                            else inputs.current.delete(row.id);
                          }}
                          aria-label={`Margin % for ${row.name}`}
                          aria-invalid={error !== null || undefined}
                          value={state.text}
                          onChange={(event) => {
                            const next = acceptMarginText(event.target.value);
                            if (next !== null) setDraft(row.id, next);
                          }}
                        />
                        <span className={styles.mPct} aria-hidden="true">
                          %
                        </span>
                      </label>
                    </span>
                    <span role="cell" className={styles.mPrice}>
                      {state.pricePaise === null ? '—' : formatInr(state.pricePaise)}
                    </span>
                  </div>
                );
              })
            : Array.from({ length: 6 }, (_, i) => (
                <div key={i} className={styles.skeletonRow} aria-hidden="true">
                  <Skeleton width="40%" height={16} />
                </div>
              ))}
        </div>
      </div>
    </Drawer>
  );
}
