import {
  formatInr,
  formatMobile,
  formatQty,
  formatSignedInr,
  fullName,
  lineAmount,
  unitLabel,
} from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { useMemo } from 'react';

import { useUiStore } from '@/features/shell';

import { type CartLine, selectTotals, useCartStore } from '../stores/cart-store';
import styles from './CartPanel.module.css';

/** The bill panel (05 §C.3.6, POS v3 L94–112). Inert while payment or sale complete is open (PF-OQ-6). */
export function CartPanel({ onPay }: { onPay: () => void }) {
  const lines = useCartStore((s) => s.lines);
  const selectedKey = useCartStore((s) => s.selectedKey);
  const customer = useCartStore((s) => s.customer);
  // Derived, not selected: a selector returning a new object would re-render forever.
  const totals = useMemo(() => selectTotals({ lines, selectedKey: null, customer: null }), [lines]);
  const inert = useUiStore((s) => s.panel.kind !== 'none');
  const empty = lines.length === 0;

  const customerLabel =
    customer === null
      ? 'Customer mobile · required'
      : [customer.name, formatMobile(customer.mobile).slice(4)].filter(Boolean).join(' · ');

  return (
    <aside className={styles.panel} aria-label="Bill">
      <div className={styles.head}>
        <button
          type="button"
          className={customer === null ? styles.customerNone : styles.customerSet}
          disabled={inert}
          aria-keyshortcuts="F4"
          onClick={() => {
            useUiStore
              .getState()
              .openCustomer(
                'bill',
                customer === null
                  ? undefined
                  : { digits: customer.mobile, name: customer.name ?? '' },
              );
          }}
        >
          <span className={styles.icon}>
            <Icon name="user" />
          </span>
          <span className={styles.customerText}>{customerLabel}</span>
          <span className={styles.hint}>F4</span>
        </button>
        <span className={styles.count}>
          {lines.length} {lines.length === 1 ? 'line' : 'lines'}
        </span>
      </div>

      <div className={styles.lines}>
        {empty ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="receipt" />
            </span>
            <span>
              Tap a product, or press <b className={styles.kbd}>F2</b> to search.
            </span>
          </div>
        ) : (
          <ul className={styles.list}>
            {lines.map((l) => (
              <Line key={l.key} line={l} selected={l.key === selectedKey} inert={inert} />
            ))}
          </ul>
        )}
      </div>

      <div className={styles.foot}>
        <div className={styles.row}>
          <span>Items {lines.length}</span>
          <button
            type="button"
            className={styles.disc}
            onClick={() => {
              useUiStore.getState().toast('Next build');
            }}
          >
            Disc ₹0 <span className={styles.discKey}>F9</span>
          </button>
        </div>
        <div className={styles.roundOff}>
          <span>Round off</span>
          <span>{formatSignedInr(totals.roundOffPaise, { decimals: 2 })}</span>
        </div>
        <div className={styles.totalRow}>
          <span className={styles.totalLabel}>TOTAL</span>
          <span className={styles.total} aria-live="polite">
            {formatInr(totals.totalPaise)}
          </span>
        </div>
        <div className={styles.buttons}>
          <button
            type="button"
            className={styles.clear}
            disabled={inert}
            aria-keyshortcuts="Escape"
            onClick={() => {
              useCartStore.getState().clearLines();
            }}
          >
            Clear<span className={styles.clearKey}>Esc</span>
          </button>
          <button
            type="button"
            className={empty ? styles.payOff : styles.pay}
            disabled={empty || inert}
            aria-keyshortcuts="F12"
            onClick={onPay}
          >
            {customer === null
              ? `Add mobile · Pay ${formatInr(totals.totalPaise)}`
              : `Pay ${formatInr(totals.totalPaise)}`}
            <span className={styles.payKey}>F12</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

function Line({ line: l, selected, inert }: { line: CartLine; selected: boolean; inert: boolean }) {
  return (
    <li className={selected ? styles.lineSelected : styles.line}>
      <button
        type="button"
        className={styles.lineMain}
        aria-pressed={selected}
        disabled={inert}
        onClick={() => {
          useCartStore.getState().select(l.key);
        }}
      >
        <span className={styles.lineName}>
          <span className={styles.name}>{fullName(l.name, l.nameHi)}</span>
          <span className={styles.rate}>
            {formatInr(l.unitPricePaise)} / {unitLabel(l.unit)}
          </span>
        </span>
        <span className={styles.qty}>{formatQty(l.unit, l.qtyMilli)}</span>
        <span className={styles.amount}>
          {formatInr(lineAmount(l.unitPricePaise, l.qtyMilli), { decimals: 2 })}
        </span>
      </button>
      {selected && (
        <button
          type="button"
          className={styles.remove}
          aria-label="Remove line"
          disabled={inert}
          onClick={() => {
            useCartStore.getState().remove(l.key);
          }}
        >
          <Icon name="x" />
        </button>
      )}
    </li>
  );
}
