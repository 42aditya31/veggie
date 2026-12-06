import { formatInr, formatMobile } from '@vp/domain';
import { MOBILE_MESSAGE } from '@vp/pos-contracts';
import { Icon } from '@vp/ui-tokens/icons';

import { useCartStore } from '@/features/cart';
import { playSound, useKeyAction, useUiStore } from '@/features/shell';
import { initials } from '@/shared/lib/format';

import { useCustomerLookup } from '../api/use-customer-lookup';
import { appendMobileDigit, displayMobile, isValidMobile } from '../lib/mobile-entry';
import styles from './CustomerMobileModal.module.css';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'] as const;

/** "Customer mobile" (05 §C.5): needed for every bill; nothing is written until the sale. */
export function CustomerMobileModal() {
  const modal = useUiStore((s) => s.modal);
  if (modal.kind !== 'customerMobile') return null;
  return (
    <Modal
      mode={modal.mode}
      digits={modal.digits}
      name={modal.name}
      error={modal.error}
      shake={modal.shake}
    />
  );
}

interface ModalProps {
  mode: 'bill' | 'pay';
  digits: string;
  name: string;
  error: string | null;
  shake: number;
}

function Modal({ mode, digits, name, error, shake }: ModalProps) {
  const ui = useUiStore.getState;
  const lookup = useCustomerLookup(digits);
  // The lookup is an aid: on error the list simply hides (05 §C.5.3).
  const matches = digits.length >= 4 && !lookup.isError ? (lookup.data?.items ?? []) : [];
  const exact =
    digits.length === 10 ? matches.find((m) => m.exact && m.mobile === digits) : undefined;
  const known = exact !== undefined && !exact.nameIsPlaceholder ? exact : null;
  const isNew = digits.length === 10 && known === null;
  const first = known?.name.split(' ')[0] ?? '';
  const saveLabel =
    mode === 'pay'
      ? known !== null
        ? `Use ${first} · go to payment`
        : 'Continue to payment'
      : known !== null
        ? `Use ${first}`
        : 'Add to bill';

  const press = (k: (typeof KEYS)[number]) => {
    const next = k === '⌫' ? digits.slice(0, -1) : k === 'C' ? '' : appendMobileDigit(digits, k);
    ui().patchModal({ digits: next, error: null });
  };

  const save = () => {
    if (!isValidMobile(digits)) {
      playSound('bop');
      ui().patchModal({ error: MOBILE_MESSAGE });
      ui().shakeModal();
      return;
    }
    // A stored real name wins over anything typed ([Confirmed] L398).
    const typed = name.trim().slice(0, 80);
    const chosen = known !== null ? known.name : typed === '' ? null : typed;
    useCartStore
      .getState()
      .setCustomer({ mobile: digits, name: chosen, nameKnown: known !== null });
    playSound('tick');
    ui().closeModal();
    const who = `${chosen ?? 'Customer'} · ${formatMobile(digits)}`;
    if (mode === 'pay') {
      ui().toast(`${who} · now take payment`);
      ui().openPayment();
    } else {
      ui().toast(`${who} added to the bill`);
    }
  };

  useKeyAction('customerDigit', ({ digit }) => {
    if (digit >= '0' && digit <= '9') press(digit as (typeof KEYS)[number]);
  });
  useKeyAction('customerBackspace', () => {
    press('⌫');
  });
  useKeyAction('customerSave', save);
  useKeyAction('customerClose', () => {
    ui().closeModal();
  });

  const displayClass =
    error !== null ? styles.numberError : digits.length === 10 ? styles.numberDone : styles.number;

  return (
    <>
      <div
        className={styles.scrim}
        aria-hidden
        onClick={() => {
          ui().closeModal();
        }}
      />
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="vp-customer-title"
      >
        <div className={styles.head}>
          <span className={styles.titles}>
            <h2 id="vp-customer-title" className={styles.title}>
              Customer mobile
            </h2>
            <span className={styles.sub}>Needed for every bill.</span>
          </span>
          <button
            type="button"
            className={styles.close}
            aria-label="Close"
            onClick={() => {
              ui().closeModal();
            }}
          >
            <Icon name="x" />
          </button>
        </div>

        <div
          key={shake}
          className={[displayClass, shake > 0 ? styles.shake : ''].join(' ')}
          aria-label="Mobile number"
          role="img"
        >
          <span className={styles.prefix}>+91</span>
          <span className={digits === '' ? styles.digitsEmpty : styles.digits}>
            {displayMobile(digits)}
          </span>
          <span className={styles.counter}>{digits.length}/10</span>
        </div>

        {matches.length > 0 && (
          <div className={styles.matches}>
            {matches.map((m) => (
              <button
                key={m.id}
                type="button"
                className={m.exact ? styles.matchExact : styles.match}
                onClick={() => {
                  ui().patchModal({
                    digits: m.mobile,
                    name: m.nameIsPlaceholder ? '' : m.name,
                    error: null,
                  });
                }}
              >
                <span className={styles.avatar} aria-hidden>
                  {initials(m.name)}
                </span>
                <span className={styles.matchText}>
                  <span className={styles.matchName}>{m.name}</span>
                  <span className={styles.matchMobile}>{formatMobile(m.mobile)}</span>
                </span>
                {m.udhaarDuePaise > 0 && (
                  <span className={styles.udhaar}>Udhaar {formatInr(m.udhaarDuePaise)}</span>
                )}
              </button>
            ))}
          </div>
        )}

        {isNew && (
          <label className={styles.nameField}>
            <span className={styles.nameLabel}>New customer · name (optional)</span>
            <input
              className={styles.nameInput}
              value={name}
              maxLength={80}
              placeholder="e.g. Asha"
              onChange={(e) => {
                ui().patchModal({ name: e.target.value });
              }}
            />
          </label>
        )}

        <div className={styles.keypad}>
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className={styles.key}
              aria-label={k === 'C' ? 'Clear number' : k === '⌫' ? 'Delete last digit' : k}
              onClick={() => {
                press(k);
              }}
            >
              {k === '⌫' ? <Icon name="backspace" /> : k}
            </button>
          ))}
        </div>

        {error !== null && (
          <span className={styles.error} role="alert">
            {error}
          </span>
        )}

        <div className={styles.buttons}>
          <button
            type="button"
            className={styles.cancel}
            onClick={() => {
              ui().closeModal();
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className={digits.length === 10 ? styles.save : styles.saveOff}
            aria-keyshortcuts="Enter"
            onClick={save}
          >
            {saveLabel}
            <span className={styles.saveKey}>Enter</span>
          </button>
        </div>
      </div>
    </>
  );
}
