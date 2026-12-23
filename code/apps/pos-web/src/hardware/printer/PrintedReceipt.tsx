import { type ReceiptModel, type ReceiptPaper, ThermalReceipt } from '@vp/receipt';
import { Logo } from '@vp/ui-tokens/logo';

import styles from './PrintedReceipt.module.css';

/** Logo size in px, so the rotated wordmark fits the paper width. */
const WATERMARK_SIZE: Record<ReceiptPaper, number> = { '80': 50, '58': 36 };

/** The receipt (05 §D.7.2) with the Veggie Point logo, as in the POS and Admin, as a watermark. */
export function PrintedReceipt({ model, paper }: { model: ReceiptModel; paper: ReceiptPaper }) {
  return (
    <div className={styles.sheet}>
      <div className={styles.receipt}>
        <ThermalReceipt model={model} paper={paper} mode="print" />
      </div>
      <div className={styles.watermark} aria-hidden>
        <div className={styles.mark}>
          <Logo size={WATERMARK_SIZE[paper]} variant="mono" tagline label="" />
        </div>
      </div>
    </div>
  );
}
