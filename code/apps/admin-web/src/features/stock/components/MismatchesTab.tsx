import type { MismatchesResponse } from '@vp/admin-contracts';
import { formatDate } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';

import { acceptQtyText, parseQtyInput } from '@/features/products';
import { isApiError, useIdempotencyKey } from '@/shared/api';
import { formatQty, unitLabel } from '@/shared/lib/format';
import { Button, ErrorState, Skeleton, TextField, toastBus } from '@/shared/ui';

import { useCountStock } from '../api/mutations';
import { useMismatchesQuery } from '../api/queries';
import styles from './Stock.module.css';

type Item = MismatchesResponse['items'][number];

/** Mismatches tab (03 C.8, #24/#25): count the shelf and correct. */
export function MismatchesTab({ canAdjust }: { canAdjust: boolean }): ReactElement {
  const list = useMismatchesQuery(true);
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
      <div className={styles.skeletonRow} aria-hidden="true">
        <Skeleton width="60%" height={16} />
      </div>
    );
  } else if (list.data.items.length === 0) {
    body = (
      <div className={styles.allMatch}>
        <span className={styles.allMatchIcon} aria-hidden="true">
          <Icon name="checkCircle" />
        </span>
        <p className={styles.allMatchTitle}>All counts match</p>
        <p className={styles.allMatchText}>
          Mismatches appear when the counter sells more than the system shows.
        </p>
      </div>
    );
  } else {
    body = (
      <>
        {list.data.items.map((item) => (
          <MismatchRow key={item.productId} item={item} canAdjust={canAdjust} />
        ))}
      </>
    );
  }
  return <div className={styles.card}>{body}</div>;
}

function MismatchRow({ item, canAdjust }: { item: Item; canAdjust: boolean }): ReactElement {
  const count = useCountStock();
  const idem = useIdempotencyKey();
  const [text, setText] = useState('');
  const unit = unitLabel(item.unit);
  const note =
    item.mismatchSince === null
      ? 'Counter sold more than stock. Count the shelf and correct.'
      : `Counter sold more than stock on ${formatDate(item.mismatchSince)}. Count the shelf and correct.`;

  const onCorrect = () => {
    const countedMilli = parseQtyInput(text, item.unit);
    if (countedMilli === null) {
      toastBus.show({ tone: 'alert', text: 'Enter the counted quantity' });
      return;
    }
    if (count.isPending) return;
    const body = { productId: item.productId, countedMilli };
    void count.mutateAsync({ body, key: idem.keyFor(body) }).then(
      () => {
        idem.reset();
        toastBus.show({ text: `${item.name} corrected to ${formatQty(countedMilli, item.unit)}` });
      },
      (error: unknown) => {
        if (isApiError(error) && error.status < 500 && error.code !== 'NETWORK') {
          toastBus.show({ tone: 'error', text: error.message });
        }
      },
    );
  };

  return (
    <div role="group" aria-label={item.name} className={styles.misRow}>
      <span className={styles.misName}>
        <span className={styles.misTitle}>{item.name}</span>
        <span className={styles.note}>{note}</span>
      </span>
      <span className={styles.shows}>
        <span className={styles.fieldLabel}>System shows</span>
        <span className={styles.showsValue}>{formatQty(item.onHandMilli, item.unit)}</span>
      </span>
      {canAdjust ? (
        <>
          <TextField
            label={`Counted now (${unit})`}
            placeholder="Count on shelf"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onChange={(event) => {
              const next = acceptQtyText(event.target.value, item.unit);
              if (next !== null) setText(next);
            }}
          />
          <Button size={44} loading={count.isPending} onClick={onCorrect}>
            Count &amp; correct
          </Button>
        </>
      ) : null}
    </div>
  );
}
