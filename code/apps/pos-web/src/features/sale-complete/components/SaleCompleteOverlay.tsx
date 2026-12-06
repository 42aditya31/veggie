import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInr } from '@vp/domain';
import { type BillDetail, getBill, reprintBill } from '@vp/pos-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { useEffect } from 'react';

import { useKeyAction, useUiStore } from '@/features/shell';
import { paperOf, printReceipt, toReceiptModel } from '@/hardware/printer';
import { GENERIC_MESSAGE, isApiError } from '@/shared/api/api-error';
import { request } from '@/shared/api/client';
import { ensureDeviceConfig, useDeviceConfig } from '@/shared/api/queries';
import { billKeys } from '@/shared/api/query-keys';
import { isRetryableCommand } from '@/shared/api/retry';

import { splitLine } from '../lib/split-line';
import styles from './SaleCompleteOverlay.module.css';

/** New bill 3.2 s after the overlay appears, unless held ([Confirmed] L368). */
export const AUTO_ADVANCE_MS = 3_200;

const BADGE = { printing: 'PRINTING…', printed: 'PRINTED', failed: 'NOT PRINTED' } as const;

/**
 * "₹248 received" (05 §C.7, POS v3 L71–79): every value comes from the server's sale response
 * cached under the bill number, never from the cart.
 */
export function SaleCompleteOverlay({ onNewBill }: { onNewBill: () => void }) {
  const panel = useUiStore((s) => s.panel);
  if (panel.kind !== 'saleComplete') return null;
  return (
    <Overlay billNo={panel.billNo} print={panel.print} held={panel.held} onNewBill={onNewBill} />
  );
}

async function reprint(billNo: string): Promise<BillDetail> {
  // Idempotent command: the same key on every retry (05 §B.7.3–B.7.4).
  const key = crypto.randomUUID();
  for (let attempt = 1; ; attempt += 1) {
    try {
      return (await request(reprintBill, { params: { billNo }, body: {}, idempotencyKey: key }))
        .bill;
    } catch (error) {
      if (!isRetryableCommand(error) || attempt === 3) throw error;
      await new Promise((r) => setTimeout(r, attempt * 1_000));
    }
  }
}

function Overlay(props: {
  billNo: string;
  print: 'printing' | 'printed' | 'failed';
  held: boolean;
  onNewBill: () => void;
}) {
  const { billNo, print, held, onNewBill } = props;
  const qc = useQueryClient();
  const bill = useQuery({
    queryKey: billKeys.detail(billNo),
    queryFn: ({ signal }) => request(getBill, { params: { billNo }, signal }),
    staleTime: Infinity,
  }).data;
  const width = useDeviceConfig().data?.terminal.printerWidthMm ?? 80;
  const ui = useUiStore.getState;

  useEffect(() => {
    if (held) return undefined;
    const t = setTimeout(onNewBill, AUTO_ADVANCE_MS);
    return () => {
      clearTimeout(t);
    };
  }, [held, onNewBill]);

  useKeyAction('newBill', onNewBill);

  const printAgain = async () => {
    ui().holdSaleComplete();
    if (bill === undefined) return;
    try {
      const device = await ensureDeviceConfig(qc);
      // A failed first print prints the original; after a good one it is a DUPLICATE (PF-OQ-2, OD-38).
      const duplicate = print !== 'failed';
      const source = duplicate ? await reprint(billNo) : bill;
      ui().setPrintStatus('printing');
      const result = await printReceipt({
        model: toReceiptModel(source, device, { duplicate }),
        paper: paperOf(device),
        purpose: duplicate ? 'reprint' : 'sale',
      });
      ui().setPrintStatus(result.ok ? 'printed' : 'failed');
      if (duplicate && result.ok) ui().toast(`Reprinted ${billNo} · marked DUPLICATE`);
    } catch (error) {
      ui().toast(isApiError(error) ? error.message : GENERIC_MESSAGE);
    }
  };

  return (
    <div className={styles.overlay} role="dialog" aria-label="Sale complete" aria-live="polite">
      {/* A click anywhere starts the new bill ([Confirmed] L658): a full-size button behind the content. */}
      <button
        type="button"
        className={styles.catcher}
        aria-label="New bill"
        tabIndex={-1}
        onClick={onNewBill}
      />
      <svg viewBox="0 0 24 24" className={styles.check} aria-hidden>
        <circle cx="12" cy="12" r="10.5" className={styles.ring} />
        <path d="M6.5 12.5l3.5 3.5L17.5 8.5" className={styles.tick} />
      </svg>
      {bill !== undefined && (
        <>
          <span className={styles.headline}>{formatInr(bill.totalPaise)} received</span>
          <span className={styles.split}>{splitLine(bill.payments)}</span>
        </>
      )}
      <span className={styles.billNo}>{billNo}</span>
      <div className={styles.rows}>
        <div className={styles.row}>
          <span className={styles.rowIcon}>
            <Icon name="printer" />
          </span>
          <span className={styles.rowText}>Bill printed · {width} mm printer</span>
          <span
            className={
              print === 'printing'
                ? styles.badgeBusy
                : print === 'printed'
                  ? styles.badgeOk
                  : styles.badgeFail
            }
          >
            {BADGE[print]}
          </span>
        </div>
      </div>
      <span className={styles.actions}>
        <button
          type="button"
          className={styles.ghost}
          onClick={() => {
            void printAgain();
          }}
        >
          <span className={styles.rowIcon}>
            <Icon name="printer" />
          </span>
          Print again
        </button>
        <button type="button" className={styles.filled} onClick={onNewBill}>
          <span className={styles.rowIcon}>
            <Icon name="plus" />
          </span>
          New bill
        </button>
      </span>
      <span className={styles.hint}>
        {held ? 'Press any key for a new bill' : 'New bill in 3 s or press any key'}
      </span>
    </div>
  );
}
