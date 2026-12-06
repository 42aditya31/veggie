import { useQueryClient } from '@tanstack/react-query';
import { formatInr, formatMobile } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { useEffect } from 'react';

import { selectTotals, useCartStore } from '@/features/cart';
import { useKeyAction, useRuntime, useUiStore } from '@/features/shell';
import { useDeviceConfig } from '@/shared/api/queries';
import { Spinner } from '@/shared/ui/Spinner';

import { completeSale, startPayment } from '../api/complete-sale';
import { cashOutcome, splitAmounts } from '../lib/cash';
import { upiPayload } from '../lib/upi-payload';
import { type PaymentMode, usePaymentStore } from '../stores/payment-store';
import styles from './PaymentPanel.module.css';
import { UpiQr } from './UpiQr';

const MODES: readonly {
  mode: PaymentMode;
  label: string;
  icon: 'cash' | 'upi' | 'split';
  key: string;
}[] = [
  { mode: 'cash', label: 'Cash', icon: 'cash', key: 'Alt+1' },
  { mode: 'upi', label: 'UPI', icon: 'upi', key: 'Alt+2' },
  { mode: 'split', label: 'Cash + UPI', icon: 'split', key: 'Alt+3' },
];
const NOTE_CHIPS = [200, 500, 2000] as const;
const SPLIT_CHIPS = [100, 200, 300] as const;

/** The payment panel over the product area (05 §C.6, POS v3 L53–88). The cart stays inert. */
export function PaymentPanel() {
  const open = useUiStore((s) => s.panel.kind === 'payment');
  if (!open) return null;
  return <Panel />;
}

function Panel() {
  const qc = useQueryClient();
  const { connectivity } = useRuntime();
  const deps = { qc, connectivity };
  const lines = useCartStore((s) => s.lines);
  const customer = useCartStore((s) => s.customer);
  const totalPaise = selectTotals({ lines, selectedKey: null, customer }).totalPaise;
  const mode = usePaymentStore((s) => s.mode);
  const submission = usePaymentStore((s) => s.submission);
  const txn = usePaymentStore((s) => s.txn);
  const tendered = usePaymentStore((s) => s.tenderedRupees);
  const submitting = submission.status === 'submitting';
  const ui = useUiStore.getState;

  useEffect(() => {
    void startPayment({ qc, connectivity });
  }, [qc, connectivity]);

  const back = () => {
    if (usePaymentStore.getState().close()) ui().closePanel();
  };
  const complete = () => {
    if (!submitting) void completeSale(deps);
  };

  useKeyAction('paymentBack', back);
  useKeyAction('paymentComplete', complete);
  useKeyAction('paymentMode', ({ mode: m }) => {
    usePaymentStore.getState().setMode(m);
  });
  useKeyAction('paymentDigit', ({ digit }) => {
    if (!submitting) usePaymentStore.getState().typeDigit(digit);
  });
  useKeyAction('paymentBackspace', () => {
    if (!submitting) usePaymentStore.getState().backspace();
  });

  const error = submission.status === 'failed' ? submission.message : null;
  const ready = txn !== null && !submitting;

  return (
    <section className={styles.panel} aria-label="Payment">
      <div className={styles.head}>
        <button
          type="button"
          className={styles.back}
          disabled={submitting}
          aria-keyshortcuts="Escape"
          onClick={back}
        >
          <span className={styles.icon}>
            <Icon name="arrowLeft" />
          </span>
          Back<span className={styles.key}>Esc</span>
        </button>
        <h2 className={styles.title}>Payment</h2>
        <span className={styles.grow} />
        <span className={styles.total}>{formatInr(totalPaise)}</span>
      </div>

      <div className={styles.modes} role="radiogroup" aria-label="Payment mode">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            role="radio"
            aria-checked={mode === m.mode}
            aria-keyshortcuts={m.key}
            className={mode === m.mode ? styles.modeOn : styles.modeOff}
            onClick={() => {
              usePaymentStore.getState().setMode(m.mode);
            }}
          >
            <span className={styles.modeIcon}>
              <Icon name={m.icon} />
            </span>
            <span className={styles.modeLabel}>
              {m.label} <span className={styles.modeKey}>{m.key}</span>
            </span>
          </button>
        ))}
      </div>

      <div className={styles.billRow}>
        <span className={styles.overline}>Bill</span>
        {customer !== null && (
          <button
            type="button"
            className={styles.customer}
            onClick={() => {
              ui().openCustomer('bill', { digits: customer.mobile, name: customer.name ?? '' });
            }}
          >
            <span className={styles.icon}>
              <Icon name="user" />
            </span>
            {[customer.name, formatMobile(customer.mobile), 'change'].filter(Boolean).join(' · ')}
          </button>
        )}
      </div>

      <div className={styles.body}>
        {mode === 'cash' && <CashBody totalPaise={totalPaise} />}
        {mode === 'upi' && (
          <UpiBody
            totalPaise={totalPaise}
            ready={ready}
            error={error}
            onComplete={complete}
            submitting={submitting}
          />
        )}
        {mode === 'split' && <SplitBody totalPaise={totalPaise} />}
        {mode !== 'upi' && error !== null && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {mode === 'cash' && (
          <CompleteButton
            label="Cash received · Complete"
            enabled={ready && !cashOutcome(tendered, totalPaise).short}
            submitting={submitting}
            onClick={complete}
          />
        )}
        {mode === 'split' && (
          <CompleteButton
            label="Both received · Complete"
            enabled={ready}
            submitting={submitting}
            onClick={complete}
            split
          />
        )}
      </div>
    </section>
  );
}

function CompleteButton(props: {
  label: string;
  enabled: boolean;
  submitting: boolean;
  onClick: () => void;
  split?: boolean;
}) {
  return (
    <button
      type="button"
      className={[
        props.enabled || props.submitting ? styles.complete : styles.completeOff,
        props.split === true ? styles.completeSplit : '',
      ].join(' ')}
      disabled={!props.enabled}
      aria-busy={props.submitting || undefined}
      aria-keyshortcuts="Enter"
      onClick={props.onClick}
    >
      {props.submitting ? (
        <Spinner />
      ) : (
        <>
          {props.label} <span className={styles.completeKey}>Enter</span>
        </>
      )}
    </button>
  );
}

const hasPhysicalKeyboard = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;

/** On a touch-only device the display is a numeric input (PF-OQ-9); on a counter PC, typing goes through the keymap. */
function AmountInput({
  value,
  onDigits,
  className,
  label,
}: {
  value: string;
  onDigits: (d: string) => void;
  className: string | undefined;
  label: string;
}) {
  return (
    <input
      className={className}
      aria-label={label}
      inputMode="numeric"
      pattern="[0-9]*"
      readOnly={hasPhysicalKeyboard()}
      value={formatInr(value === '' ? 0 : Number(value) * 100)}
      onChange={(e) => {
        onDigits(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6));
      }}
    />
  );
}

function CashBody({ totalPaise }: { totalPaise: number }) {
  const tendered = usePaymentStore((s) => s.tenderedRupees);
  const outcome = cashOutcome(tendered, totalPaise);
  const set = (rupees: number) => {
    usePaymentStore.getState().setTendered(rupees);
  };
  return (
    <div className={styles.cash}>
      <div className={styles.cashLeft}>
        <span className={styles.overline}>Cash tendered</span>
        <AmountInput
          className={tendered === '' ? styles.tenderEmpty : styles.tender}
          label="Cash tendered"
          value={tendered}
          onDigits={(d) => {
            usePaymentStore.setState({ tenderedRupees: d });
          }}
        />
        <div className={styles.notes}>
          {NOTE_CHIPS.map((n) => (
            <button
              key={n}
              type="button"
              className={styles.note}
              onClick={() => {
                set(n);
              }}
            >
              {formatInr(n * 100)}
            </button>
          ))}
          <button
            type="button"
            className={styles.note}
            onClick={() => {
              set(Math.ceil(totalPaise / 100));
            }}
          >
            Exact
          </button>
        </div>
        <span className={styles.hint}>Type the amount on the keyboard · Enter to complete</span>
      </div>
      <div className={outcome.short ? styles.dueBox : styles.returnBox} aria-live="polite">
        <span className={styles.resultLabel}>{outcome.short ? 'Still due' : 'Return'}</span>
        <span className={styles.resultAmount}>
          {formatInr(outcome.short ? outcome.duePaise : outcome.returnPaise)}
        </span>
      </div>
    </div>
  );
}

function UpiBody(props: {
  totalPaise: number;
  ready: boolean;
  submitting: boolean;
  error: string | null;
  onComplete: () => void;
}) {
  const shop = useDeviceConfig().data?.shop;
  const upiId = shop?.upiId ?? '';
  return (
    <div className={styles.upi}>
      <div className={styles.qrPanel}>
        <span className={styles.qrTotal}>{formatInr(props.totalPaise)}</span>
        {upiId === '' ? (
          <div className={styles.notice} role="status">
            <Icon name="alert" />
            UPI is not set up. Ask the owner to add the UPI ID in the back office.
          </div>
        ) : (
          <UpiQr
            payload={upiPayload({
              upiId,
              shopName: shop?.name ?? '',
              totalPaise: props.totalPaise,
            })}
            upiId={upiId}
            totalPaise={props.totalPaise}
          />
        )}
        <span className={styles.qrLine}>{upiId} · Scan with any UPI app</span>
        <span className={styles.apps}>
          <span>GPay</span>
          <span>PhonePe</span>
          <span>Paytm</span>
          <span>BHIM</span>
        </span>
      </div>
      <div className={styles.upiSide}>
        <span className={styles.instruction}>
          Wait for the customer&apos;s payment screen to show success, then confirm.
        </span>
        {props.error !== null && (
          <p className={styles.error} role="alert">
            {props.error}
          </p>
        )}
        <button
          type="button"
          className={styles.received}
          disabled={!props.ready || upiId === ''}
          aria-busy={props.submitting || undefined}
          aria-keyshortcuts="Enter"
          onClick={props.onComplete}
        >
          {props.submitting ? (
            <Spinner />
          ) : (
            <>
              <span className={styles.receivedIcon}>
                <Icon name="check" />
              </span>
              Payment received<span className={styles.completeKey}>Enter</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function SplitBody({ totalPaise }: { totalPaise: number }) {
  const cashRupees = usePaymentStore((s) => s.splitCashRupees);
  const { cashPaise, upiPaise } = splitAmounts(cashRupees, totalPaise);
  const cashPct = totalPaise === 0 ? 0 : Math.round((cashPaise / totalPaise) * 100);
  return (
    <div className={styles.split}>
      <div className={styles.splitRow}>
        <span className={styles.splitLabel}>
          <span className={styles.dotCash} />
          Cash
        </span>
        <AmountInput
          className={styles.splitCash}
          label="Cash part"
          value={cashRupees}
          onDigits={(d) => {
            usePaymentStore.setState({ splitCashRupees: d });
          }}
        />
      </div>
      <div className={styles.splitRow}>
        <span className={styles.splitLabel}>
          <span className={styles.dotUpi} />
          UPI
        </span>
        <div className={styles.splitUpi}>{formatInr(upiPaise)}</div>
      </div>
      <div className={styles.splitChips}>
        {SPLIT_CHIPS.map((n) => (
          <button
            key={n}
            type="button"
            className={styles.note}
            onClick={() => {
              usePaymentStore.getState().setSplitCash(n);
            }}
          >
            Cash {formatInr(n * 100)}
          </button>
        ))}
      </div>
      <div className={styles.splitBalance}>
        <div className={styles.bar}>
          <span className={styles.barCash} style={{ width: `${String(cashPct)}%` }} />
          <span className={styles.barUpi} style={{ width: `${String(100 - cashPct)}%` }} />
        </div>
        <span className={styles.balanced}>Balanced · cash + UPI = {formatInr(totalPaise)}</span>
      </div>
    </div>
  );
}
