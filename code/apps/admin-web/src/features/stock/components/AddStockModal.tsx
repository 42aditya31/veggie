import type { StockOverviewResponse } from '@vp/admin-contracts';
import { type ReactElement, useState } from 'react';

import { acceptQtyText, parseQtyInput } from '@/features/products';
import { isApiError, useIdempotencyKey } from '@/shared/api';
import { formatQty, unitLabel } from '@/shared/lib/format';
import { Button, Modal, TextField, toastBus } from '@/shared/ui';

import { useReceiveStock } from '../api/mutations';
import styles from './Stock.module.css';

type Item = StockOverviewResponse['items'][number];
const QUICK = [5, 10, 25] as const;

/** "Add stock · {name}" (03 C.8): chips set the field; submit is Idem (#21). */
export function AddStockModal({
  item,
  onClose,
}: {
  item: Item;
  onClose: () => void;
}): ReactElement {
  const receive = useReceiveStock();
  const idem = useIdempotencyKey();
  const [text, setText] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const unit = unitLabel(item.unit);
  const qtyMilli = parseQtyInput(text, item.unit);
  const ready = qtyMilli !== null && qtyMilli > 0;

  const onSubmit = () => {
    if (!ready || receive.isPending) return;
    const body = { productId: item.productId, qtyMilli };
    void receive.mutateAsync({ body, key: idem.keyFor(body) }).then(
      () => {
        idem.reset();
        toastBus.show({ text: `${item.name} +${formatQty(qtyMilli, item.unit)} added` });
        onClose();
      },
      (error: unknown) => {
        if (!isApiError(error)) return;
        if (error.code === 'VALIDATION_FAILED') {
          setFieldError(error.message);
        } else if (['PRODUCT_NOT_TRACKED', 'PRODUCT_ARCHIVED', 'NOT_FOUND'].includes(error.code)) {
          toastBus.show({ tone: 'error', text: error.message });
          onClose();
        } else if (error.status < 500 && !['NETWORK', 'FORBIDDEN'].includes(error.code)) {
          // Any other refusal (e.g. a request still being saved) says why; the modal stays.
          toastBus.show({ tone: 'error', text: error.message });
        }
      },
    );
  };

  return (
    <Modal title={`Add stock · ${item.name}`} width={420} onClose={onClose}>
      <p className={styles.sub}>Now {formatQty(item.onHandMilli, item.unit)}</p>
      <TextField
        className={styles.bigQty}
        label={`Quantity received (${unit})`}
        hideLabel
        placeholder={`Quantity received (${unit})`}
        inputMode="decimal"
        autoComplete="off"
        value={text}
        error={fieldError !== null}
        onChange={(event) => {
          const next = acceptQtyText(event.target.value, item.unit);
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
      <div className={styles.chips}>
        {QUICK.map((n) => (
          <Button
            key={n}
            variant="secondary"
            onClick={() => {
              setText(String(n));
              setFieldError(null);
            }}
          >
            +{n} {unit}
          </Button>
        ))}
      </div>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button loading={receive.isPending} disabled={!ready} onClick={onSubmit}>
          Add to stock
        </Button>
      </div>
    </Modal>
  );
}
