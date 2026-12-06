import { formatInr } from '@vp/domain';

import styles from './PaymentPanel.module.css';

/**
 * The UPI QR area (05 §C.6.4). The QR encoder awaits tech-lead approval (OD-15, 05 §E.10), so this
 * renderer shows the shop's UPI ID and the amount in the designed 240 × 240 space; the customer can
 * pay by typing the ID. The approved encoder replaces this one component, using `payload`.
 */
export function UpiQr({
  payload,
  upiId,
  totalPaise,
}: {
  payload: string;
  upiId: string;
  totalPaise: number;
}) {
  return (
    <div
      className={styles.qr}
      role="img"
      aria-label={`UPI QR for ${formatInr(totalPaise)}`}
      data-payload={payload}
    >
      <span className={styles.qrId}>{upiId}</span>
      <span className={styles.qrAmount}>{formatInr(totalPaise)}</span>
    </div>
  );
}
