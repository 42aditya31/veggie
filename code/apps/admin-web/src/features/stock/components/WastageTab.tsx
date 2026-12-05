import type { ProductDto, WastageReason } from '@vp/admin-contracts';
import { costOfQtyPaise, formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useEffect, useId, useRef, useState } from 'react';

import { acceptQtyText, parseQtyInput, productIcon } from '@/features/products';
import { isApiError, useIdempotencyKey } from '@/shared/api';
import { formatQty, unitLabel } from '@/shared/lib/format';
import { formatClock, wastageReasonLabel } from '@/shared/lib/labels';
import {
  Button,
  ChipGroup,
  ErrorState,
  LockedValue,
  Select,
  Skeleton,
  TextField,
  toastBus,
} from '@/shared/ui';

import { useRecordWastage } from '../api/mutations';
import { useWastageQuery } from '../api/queries';
import { fullName } from './OverviewTab';
import styles from './Stock.module.css';
import { MASKED } from './StockKpis';

const REASONS: readonly WastageReason[] = [
  'spoiled',
  'damaged',
  'free_sample',
  'count_correction',
  'self_use',
];

/** Wastage tab (03 C.8): "Record wastage" form and "Today's wastage" log. */
export function WastageTab({
  products,
  today,
  canSeeCost,
  canAdjust,
}: {
  products: readonly ProductDto[] | undefined;
  today: string;
  canSeeCost: boolean;
  canAdjust: boolean;
}): ReactElement {
  const [flashId, setFlashId] = useState<number | null>(null);
  return (
    <div className={styles.wasteGrid}>
      {canAdjust ? (
        <WastageForm
          products={products}
          canSeeCost={canSeeCost}
          onSaved={(id) => {
            setFlashId(id);
          }}
        />
      ) : (
        <span />
      )}
      <WastageLog products={products} today={today} flashId={flashId} />
    </div>
  );
}

function WastageForm({
  products,
  canSeeCost,
  onSaved,
}: {
  products: readonly ProductDto[] | undefined;
  canSeeCost: boolean;
  onSaved: (wastageId: number) => void;
}): ReactElement {
  const titleId = useId();
  const record = useRecordWastage();
  const idem = useIdempotencyKey();
  const [picked, setPicked] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [reason, setReason] = useState<WastageReason>('spoiled');
  const [fieldError, setFieldError] = useState<string | null>(null);

  // Default: the first product in catalogue order (03 C.8), chosen once. A picked product that
  // disappears (removed elsewhere) resets the form instead of drifting to another product.
  if (products !== undefined) {
    const first = products[0];
    if (picked === null && first !== undefined) {
      setPicked(first.id);
    } else if (picked !== null && !products.some((p) => p.id === picked)) {
      setPicked(first?.id ?? null);
      setText('');
    }
  }
  const product = products?.find((p) => p.id === picked);
  const unit = product?.unit ?? 'kg';
  const qtyMilli = parseQtyInput(text, unit);
  const ready = product !== undefined && qtyMilli !== null && qtyMilli > 0;

  let preview = 'Cost is worked out from the cost price';
  if (canSeeCost && ready && product.costPaise !== undefined) {
    preview = `≈ ${formatInr(costOfQtyPaise(product.costPaise, qtyMilli), { decimals: 2 })} at cost · stock goes down`;
  }

  const onSubmit = () => {
    if (!ready || record.isPending) return;
    const body = { productId: product.id, qtyMilli, reason };
    void record.mutateAsync({ body, key: idem.keyFor(body) }).then(
      (saved) => {
        idem.reset();
        setText('');
        onSaved(saved.wastageId);
        toastBus.show({ text: `Wastage saved · ${product.name}` });
      },
      (error: unknown) => {
        if (!isApiError(error)) return;
        if (error.code === 'VALIDATION_FAILED') setFieldError(error.message);
        else if (error.status < 500 && error.code !== 'NETWORK' && error.code !== 'FORBIDDEN') {
          toastBus.show({ tone: 'error', text: error.message });
        }
      },
    );
  };

  return (
    <form
      className={styles.form}
      aria-labelledby={titleId}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      noValidate
    >
      <h2 id={titleId} className={styles.cardTitle}>
        Record wastage
      </h2>
      <Select
        label="Product"
        value={product === undefined ? '' : String(product.id)}
        onChange={(value) => {
          setPicked(Number(value));
          setText('');
          setFieldError(null);
        }}
        options={(products ?? []).map((p) => ({
          value: String(p.id),
          label: fullName(p.name, p.nameHi),
        }))}
      />
      <TextField
        label={`Quantity (${unitLabel(unit)})`}
        placeholder="e.g. 1.5"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        error={fieldError !== null}
        onChange={(event) => {
          const next = acceptQtyText(event.target.value, unit);
          if (next === null) return;
          setText(next);
          setFieldError(null);
        }}
      />
      {fieldError === null ? null : (
        <p className={styles.fieldError} role="alert">
          {fieldError}
        </p>
      )}
      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>Reason</span>
        <ChipGroup
          label="Reason"
          value={reason}
          onChange={setReason}
          options={REASONS.map((r) => ({ value: r, label: wastageReasonLabel(r) }))}
        />
      </div>
      <p className={styles.preview}>{preview}</p>
      <Button type="submit" size={44} loading={record.isPending} disabled={!ready}>
        Save wastage
      </Button>
    </form>
  );
}

function WastageLog({
  products,
  today,
  flashId,
}: {
  products: readonly ProductDto[] | undefined;
  today: string;
  flashId: number | null;
}): ReactElement {
  const titleId = useId();
  const log = useWastageQuery(today, true);
  const sentinel = useRef<HTMLDivElement>(null);
  const icons = new Map((products ?? []).map((p) => [p.id, p.icon]));
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = log;

  // Further pages load when the end of the log scrolls into view (ruling: no invented copy).
  useEffect(() => {
    const target = sentinel.current;
    // A failed page stops the paging; the retry below asks again.
    if (!target || !hasNextPage || isFetchNextPageError) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const first = log.data?.pages[0];
  const rows = log.data?.pages.flatMap((page) => page.items) ?? [];
  let total: string | null = null;
  if (first) {
    const cost = first.summary.totalCostPaise;
    total = `${cost === undefined ? MASKED : formatInr(cost, { decimals: 2 })} at cost`;
  }

  let body: ReactElement;
  if (log.isError && !log.data) {
    body = (
      <ErrorState
        onRetry={() => void log.refetch()}
        requestId={isApiError(log.error) ? log.error.requestId : null}
      />
    );
  } else if (!log.data) {
    body = (
      <div className={styles.skeletonRow} aria-hidden="true">
        <Skeleton width="60%" height={16} />
      </div>
    );
  } else if (rows.length === 0) {
    body = <p className={styles.empty}>No wastage recorded today.</p>;
  } else {
    body = (
      <div role="table" aria-labelledby={titleId}>
        {rows.map((row) => (
          <div
            key={row.id}
            role="row"
            className={`${styles.logRow} ${row.id === flashId ? (styles.flash ?? '') : ''}`}
          >
            <span role="cell" className={styles.product}>
              <span className={styles.tile} aria-hidden="true">
                <Icon name={productIcon(icons.get(row.productId) ?? 'leaf')} />
              </span>
              {row.productName}
            </span>
            <span role="cell">{formatQty(row.qtyMilli, row.unit)}</span>
            <span role="cell">
              <span className={styles.reason}>{wastageReasonLabel(row.reason)}</span>
            </span>
            <span role="cell" className={styles.cost}>
              {row.costPaise === undefined ? (
                <LockedValue />
              ) : (
                formatInr(row.costPaise, { decimals: 2 })
              )}
            </span>
            <span role="cell" className={styles.time}>
              {formatClock(row.createdAt)}
            </span>
          </div>
        ))}
        {isFetchNextPageError ? (
          <ErrorState
            onRetry={() => void fetchNextPage()}
            requestId={isApiError(log.error) ? log.error.requestId : null}
          />
        ) : (
          <div ref={sentinel} className={styles.sentinel} />
        )}
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.logHead}>
        <h2 id={titleId} className={styles.cardTitle}>
          Today&apos;s wastage
        </h2>
        {total === null ? null : <span className={styles.total}>{total}</span>}
      </div>
      {body}
    </section>
  );
}
