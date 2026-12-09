import { type ReceiptPaper, ThermalReceipt } from '@vp/receipt';
import { Icon } from '@vp/ui-tokens/icons';
import type { ReactElement } from 'react';

import { useSettingsQuery } from '@/features/settings';
import { isApiError } from '@/shared/api';
import { ErrorState, SegmentedControl, Skeleton, toastBus } from '@/shared/ui';

import { useReprintBill } from '../api/mutations';
import { useBillQuery } from '../api/queries';
import { toReceiptModel } from '../model/bill-view';
import styles from './Invoices.module.css';

/**
 * Paper switch + thermal preview + "Reprint" (03 C.10). The preview is `@vp/receipt`, the same
 * document the POS prints, from the stored bill (#32) and the shop settings (#87).
 */
export function ReceiptPanel({
  billNo,
  paper,
  onPaper,
  canReprint,
}: {
  billNo: string | null;
  paper: ReceiptPaper;
  onPaper: (paper: ReceiptPaper) => void;
  canReprint: boolean;
}): ReactElement {
  const bill = useBillQuery(billNo);
  const settings = useSettingsQuery();
  const reprint = useReprintBill();

  const onReprint = () => {
    if (billNo === null || reprint.isPending) return;
    reprint.mutate(billNo, {
      onSuccess: () => {
        const detail = bill.data;
        if (detail !== undefined && settings.data !== undefined) {
          const model = toReceiptModel(detail, settings.data, { duplicate: true });
          void import('../print/print-receipt').then((m) => m.printReceipt(model, paper));
        }
        toastBus.show({ tone: 'success', text: 'Reprinted · marked DUPLICATE' });
      },
      onError: (error) => {
        if (!isApiError(error)) return;
        if (error.code === 'RATE_LIMITED') {
          toastBus.show({
            tone: 'error',
            text: `Too many requests. Try again in ${String(error.retryAfterSeconds ?? 30)} s.`,
          });
        } else if (error.status < 500 && error.code !== 'NETWORK') {
          toastBus.show({ tone: 'error', text: error.message });
        }
      },
    });
  };

  let tray: ReactElement;
  if (billNo === null) {
    tray = <p className={styles.trayNote}>Pick a bill to preview it.</p>;
  } else if (bill.isError && isApiError(bill.error) && bill.error.code === 'NOT_FOUND') {
    tray = <p className={styles.trayNote}>Not found.</p>;
  } else if ((bill.isError && !bill.data) || (settings.isError && !settings.data)) {
    const failed = bill.isError ? bill : settings;
    tray = (
      <ErrorState
        onRetry={() => void failed.refetch()}
        requestId={isApiError(failed.error) ? failed.error.requestId : null}
      />
    );
  } else if (bill.data === undefined || settings.data === undefined) {
    tray = <Skeleton width={paper === '58' ? 219 : 302} height={420} />;
  } else {
    tray = (
      <ThermalReceipt
        model={toReceiptModel(bill.data, settings.data, { duplicate: bill.data.reprintCount > 0 })}
        paper={paper}
      />
    );
  }

  return (
    <section className={styles.right} aria-label="Receipt preview">
      <div className={styles.paperBar}>
        <SegmentedControl<ReceiptPaper>
          label="Paper width"
          width={180}
          value={paper}
          onChange={onPaper}
          options={[
            { value: '80', label: '80 mm', controls: 'invoice-tray' },
            { value: '58', label: '58 mm', controls: 'invoice-tray' },
          ]}
        />
        <span className={styles.spacer} />
        <span className={styles.caption}>Thermal preview · 1-bit</span>
      </div>
      <div id="invoice-tray" className={styles.tray}>
        {tray}
      </div>
      {canReprint && billNo !== null && bill.data !== undefined ? (
        <button
          type="button"
          className={styles.reprint}
          disabled={reprint.isPending}
          onClick={onReprint}
        >
          <span className={styles.reprintIcon} aria-hidden="true">
            <Icon name="printer" />
          </span>
          Reprint
        </button>
      ) : null}
    </section>
  );
}
