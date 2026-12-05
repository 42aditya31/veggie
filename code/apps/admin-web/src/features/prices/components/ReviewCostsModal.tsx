import type { DailyCostsRequest, PricesResponse } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { type ReactElement, useState } from 'react';
import { z } from 'zod';

import { isApiError } from '@/shared/api';
import { Button, ErrorState, LockedValue, Modal, Spinner, toastBus } from '@/shared/ui';

import { useSaveDailyCosts } from '../api/mutations';
import { usePreviewQuery } from '../api/queries';
import { editsLabel, savedLabel } from '../model/edits';
import styles from './Prices.module.css';

type Row = PricesResponse['items'][number];
const ProductDetails = z.object({ productId: z.number().int() });

interface ReviewCostsModalProps {
  /** Every draft to check (Owner: the counted ones; Manager: all, the server counts). */
  items: DailyCostsRequest['items'];
  rows: ReadonlyMap<number, Row>;
  canSeeCost: boolean;
  /** Shown until the preview answers. */
  fallbackTitle: string;
  onClose: () => void;
  /** Products done with: their drafts are dropped. */
  onSaved: (savedIds: number[], doneIds: number[]) => void;
  onArchived: (productId: number | null) => void;
}

/** "Review … · … prices change" (03 C.6): server-computed rows, then save (#10, #11). */
export function ReviewCostsModal({
  items,
  rows,
  canSeeCost,
  fallbackTitle,
  onClose,
  onSaved,
  onArchived,
}: ReviewCostsModalProps): ReactElement {
  const preview = usePreviewQuery(items, true);
  const save = useSaveDailyCosts();
  // One key per review: a retried "Save" of the same review is the same action (03 B.10.3).
  const [key] = useState(() => crypto.randomUUID());
  const [mrpError, setMrpError] = useState<{ productId: number; message: string } | null>(null);

  const counted = preview.data?.items.filter((item) => item.counted) ?? [];
  const costOf = new Map(items.map((i) => [i.productId, i.costPaise]));
  const blocked = counted.some((item) => item.mrpExceeded) || mrpError !== null;
  const title = preview.data
    ? `Review ${editsLabel(preview.data.summary.costsEntered, preview.data.summary.pricesChange)}`
    : `Review ${fallbackTitle}`;

  const onSave = () => {
    const body = counted.flatMap((item) => {
      const costPaise = costOf.get(item.productId);
      return costPaise === undefined ? [] : [{ productId: item.productId, costPaise }];
    });
    // mutateAsync, not per-call callbacks: the save's refetch can unmount this modal (the drafts
    // now equal the saved costs) before the result arrives, and TanStack skips callbacks of an
    // unmounted observer — the toast and the draft clean-up must still happen.
    void save.mutateAsync({ items: body, key }).then(
      (data) => {
        if (data.summary.saved === 0) toastBus.show({ tone: 'info', text: 'No changes to save' });
        else toastBus.show({ text: savedLabel(data.summary.saved) });
        const savedIds = data.saved.map((s) => s.productId);
        onSaved(
          savedIds,
          data.summary.saved === 0 ? items.map((i) => i.productId) : [...savedIds, ...data.skipped],
        );
      },
      (error: unknown) => {
        if (!isApiError(error)) return;
        const details = ProductDetails.safeParse(error.details);
        if (error.code === 'PRICE_ABOVE_MRP' && details.success) {
          setMrpError({ productId: details.data.productId, message: error.message });
        } else if (error.code === 'PRODUCT_ARCHIVED') {
          toastBus.show({ tone: 'error', text: error.message });
          onArchived(details.success ? details.data.productId : null);
        } else if (error.code === 'VALIDATION_FAILED' || error.code === 'NOT_FOUND') {
          toastBus.show({ tone: 'error', text: error.message });
        }
      },
    );
  };

  let body: ReactElement;
  if (preview.isError) {
    body = (
      <ErrorState
        onRetry={() => void preview.refetch()}
        requestId={isApiError(preview.error) ? preview.error.requestId : null}
      />
    );
  } else if (!preview.data) {
    body = (
      <div className={styles.reviewLoading} role="status" aria-label="Loading">
        <Spinner />
      </div>
    );
  } else {
    body = (
      <div className={`${styles.reviewList} vp-thin`}>
        {counted.map((item) => {
          const row = rows.get(item.productId);
          const serverMrp = mrpError?.productId === item.productId ? mrpError.message : null;
          const danger = item.mrpExceeded || serverMrp !== null;
          let tone = '';
          if (danger) tone = styles.reviewDanger ?? '';
          else if (item.bigChange) tone = styles.reviewBig ?? '';
          return (
            <div key={item.productId} className={`${styles.reviewRow} ${tone}`}>
              <span className={styles.reviewName}>
                <span className={styles.reviewProduct}>
                  {row?.name ?? `#${String(item.productId)}`}
                </span>
                {danger ? (
                  <span className={styles.reviewDangerText}>
                    {serverMrp ?? 'Price goes above MRP. Lower the margin in Products.'}
                  </span>
                ) : null}
                {!danger && item.bigChange ? (
                  <span className={styles.reviewBigText}>
                    Big cost change. Check it is not a typo.
                  </span>
                ) : null}
              </span>
              <span>
                {canSeeCost &&
                item.oldCostPaise !== undefined &&
                item.newCostPaise !== undefined ? (
                  `${formatInr(item.oldCostPaise, { decimals: 2 })} → ${formatInr(item.newCostPaise, { decimals: 2 })}`
                ) : (
                  <LockedValue />
                )}
              </span>
              <span>
                {formatInr(item.oldPricePaise)} → {formatInr(item.newPricePaise)}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <Modal title={title} width={680} onClose={onClose}>
      <div className={styles.reviewHead} aria-hidden="true">
        <span>Product</span>
        <span>Cost</span>
        <span>Selling price</span>
      </div>
      {body}
      <p className={styles.explainer}>
        Prices are worked out from each product&apos;s margin and rounded to the nearest rupee. They
        go live on the POS straight away. Bills already made keep their price.
      </p>
      {blocked ? <p className={styles.blockedHelp}>Fix the rows marked in red to save.</p> : null}
      <div className={styles.reviewActions}>
        <Button variant="secondary" onClick={onClose}>
          Back to edit
        </Button>
        <Button
          onClick={onSave}
          loading={save.isPending}
          disabled={blocked || counted.length === 0 || save.isPending}
        >
          Save &amp; update prices
        </Button>
      </div>
    </Modal>
  );
}
