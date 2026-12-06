import { Logo } from '@vp/ui-tokens/logo';

import { receiptRows } from './lines';
import { type ReceiptModel, type ReceiptPaper, receiptTitle } from './receipt-model';
import styles from './ThermalReceipt.module.css';

export interface ThermalReceiptProps {
  model: ReceiptModel;
  paper: ReceiptPaper;
  /** `preview` (Admin, default) or `print` (POS iframe). */
  mode?: 'preview' | 'print';
}

/**
 * The thermal receipt (05 §D.7.2), laid out from the Admin v3 thermal preview (L222–237): 1-bit
 * black on white, JetBrains Mono, 302 px on 80 mm and 219 px on 58 mm paper.
 */
export function ThermalReceipt({ model: m, paper, mode = 'preview' }: ThermalReceiptProps) {
  const rows = receiptRows(m);
  const title = receiptTitle(m.gstMode);
  const duplicate = m.mark === 'DUPLICATE';
  return (
    <div className={paper === '80' ? styles.paper80 : styles.paper58} data-paper={paper}>
      {/* A 12 % grey watermark vanishes on a 1-bit head: print mode adds a solid line (PF-OQ-3). */}
      {duplicate && mode === 'preview' && (
        <span className={styles.watermark} data-testid="receipt-watermark" aria-hidden>
          DUPLICATE
        </span>
      )}
      <div className={styles.head}>
        <Logo size={20} variant="mono" tagline={false} label={m.shop.name} />
        <span>
          {m.shop.addressLines.map((line) => (
            <span key={line} className={styles.block}>
              {line}
            </span>
          ))}
          {m.shop.phone !== null && <span className={styles.block}>{m.shop.phone}</span>}
        </span>
        {m.gstMode === 'regular' && m.shop.gstin !== null && <span>GSTIN {m.shop.gstin}</span>}
        <span className={styles.title}>{title}</span>
        {duplicate && mode === 'print' && (
          <span className={styles.duplicate} data-testid="receipt-duplicate-line">
            DUPLICATE
          </span>
        )}
      </div>
      <div className={styles.rule} />
      <div className={styles.row}>
        <span>{m.billNo}</span>
      </div>
      {rows.cashier !== null && <div>{rows.cashier}</div>}
      {rows.revision !== null && <div className={styles.bold}>{rows.revision}</div>}
      <div className={styles.row}>
        <span>{rows.issuedAt}</span>
        <span>{rows.customer}</span>
      </div>
      <div className={styles.rule} />
      {m.testBill === true ? (
        <div className={styles.test}>TEST BILL</div>
      ) : (
        rows.lines.map((l, i) => (
          <div key={`${String(i)}-${l.name}`} className={styles.line}>
            <span>{l.name}</span>
            <span className={styles.row}>
              <span>{l.left}</span>
              <span>{l.right}</span>
            </span>
          </div>
        ))
      )}
      <div className={styles.rule} />
      <div className={styles.row}>
        <span>{rows.items.left}</span>
        <span>{rows.items.right}</span>
      </div>
      {rows.delivery !== null && (
        <div className={styles.row}>
          <span>Delivery</span>
          <span>{rows.delivery}</span>
        </div>
      )}
      <div className={styles.row}>
        <span>Round off</span>
        <span>{rows.roundOff}</span>
      </div>
      <div className={styles.total}>
        <span>TOTAL</span>
        <span>{rows.total}</span>
      </div>
      {rows.paid !== null && <div className={styles.paid}>{rows.paid}</div>}
      <div className={styles.ruleEnd} />
      <div className={styles.foot}>
        <span className={styles.block}>Thank you · Fresh Everyday</span>
        {m.shop.upiId !== null && <span className={styles.block}>{m.shop.upiId}</span>}
      </div>
    </div>
  );
}
