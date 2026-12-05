import { formatInr, formatQty, fullName } from '@vp/domain';
import type { CatalogProduct } from '@vp/pos-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { useEffect } from 'react';

import { selectQtyInCart, useCartStore } from '@/features/cart';
import { useCatalog } from '@/features/catalog';
import { playSound, useKeyAction, useUiStore } from '@/features/shell';
import { netMilli, scaleAdapter, scaleReady, scaleStatus, useScaleStore } from '@/hardware/scale';

import { formatWeight3 } from '../lib/format-weight';
import { gramsHint, stockWarning } from '../lib/hints';
import { appendEntry } from '../lib/typed-entry';
import { type WeightMode, weightResult } from '../lib/weight-calc';
import styles from './WeightEntryModal.module.css';

const MODES: readonly (readonly [WeightMode, string])[] = [
  ['kg', 'kg'],
  ['g', 'grams'],
  ['amt', '₹ amount'],
];
const CHIPS: readonly (readonly [string, string])[] = [
  ['0.25', '250 g'],
  ['0.5', '500 g'],
  ['1', '1 kg'],
  ['2', '2 kg'],
  ['5', '5 kg'],
];
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'] as const;
const SCALE_OFF = 'Scale is off. Turn it on from the scale button at the top.';

/** The weight entry modal (05 §C.4, POS v3 L192–213). */
export function WeightEntryModal() {
  const modal = useUiStore((s) => s.modal);
  const products = useCatalog().data?.index.all;
  if (modal.kind !== 'weightEntry') return null;
  const product = products?.find((p) => p.id === modal.productId);
  if (product === undefined) return null;
  return (
    <Modal
      product={product}
      source={modal.source}
      mode={modal.mode}
      entry={modal.entry}
      shake={modal.shake}
    />
  );
}

interface ModalProps {
  product: CatalogProduct;
  source: 'scale' | 'manual';
  mode: WeightMode;
  entry: string;
  shake: number;
}

function Modal({ product: p, source, mode, entry, shake }: ModalProps) {
  const net = useScaleStore(netMilli);
  const status = useScaleStore(scaleStatus);
  const tare = useScaleStore((s) => s.tareMilli);
  const inCart = useCartStore((s) => selectQtyInCart(s, p.id));
  const ui = useUiStore.getState;

  // The product went OUT while the modal was open (05 §C.4.5).
  useEffect(() => {
    if (p.out) {
      ui().closeModal();
      ui().toast(`${p.name} is out of stock`);
    }
  }, [p.out, p.name, ui]);

  const result = weightResult({ source, mode, entry, pricePaise: p.pricePaise, netMilli: net });
  const ready =
    source === 'scale' ? status === 'STEADY' && result.qtyMilli > 0 : result.qtyMilli > 0;
  const qtyText = result.qtyMilli > 0 ? formatQty(p.unit, result.qtyMilli) : '0 g';
  const amountText = formatInr(result.amountPaise, { decimals: 2 });
  const hint = source === 'manual' ? gramsHint(mode, entry) : null;
  const warning = stockWarning(p, inCart, result.qtyMilli);

  const add = () => {
    if (source === 'scale' && !ready) {
      playSound('bop');
      ui().toast(
        result.qtyMilli > 0 ? 'Wait for the weight to settle' : 'Put the item on the scale',
      );
      return;
    }
    if (result.qtyMilli <= 0) {
      playSound('bop');
      ui().shakeModal();
      return;
    }
    useCartStore.getState().addWeighed(p, result.qtyMilli, result.entryMode);
    playSound('tick');
    ui().closeModal();
  };
  const press = (k: string) => {
    if (k === '⌫') {
      ui().patchModal({ entry: entry.slice(0, -1) });
      return;
    }
    // Typing on "From scale" switches to Type weight with a fresh entry ([Confirmed] L427).
    if (source === 'scale') ui().patchModal({ source: 'manual', entry: appendEntry('', k) });
    else ui().patchModal({ entry: appendEntry(entry, k) });
  };
  const fromScale = () => {
    if (!scaleReady(useScaleStore.getState())) {
      ui().toast(SCALE_OFF);
      return;
    }
    ui().patchModal({ source: 'scale', entry: '' });
    useScaleStore.getState().markUnstable();
    scaleAdapter().markUnstable();
  };
  const reweigh = () => {
    useScaleStore.getState().markUnstable();
    scaleAdapter().markUnstable();
  };

  useKeyAction('weightKey', ({ key }) => {
    press(key);
  });
  useKeyAction('weightBackspace', () => {
    press('⌫');
  });
  useKeyAction('weightAdd', add);
  useKeyAction('weightClose', () => {
    ui().closeModal();
  });
  useKeyAction('weightTare', () => {
    useScaleStore.getState().toggleTare();
  });
  useKeyAction('weightReweigh', reweigh);

  const addLabel =
    source === 'scale' && !ready
      ? result.qtyMilli > 0
        ? 'Waiting for a steady weight…'
        : 'Put the item on the scale'
      : `Add to bill · ${qtyText} · ${amountText}`;

  return (
    <>
      <div
        className={styles.scrim}
        data-testid="weight-scrim"
        onClick={() => {
          ui().closeModal();
        }}
        aria-hidden
      />
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="vp-weight-title"
      >
        <div className={styles.head}>
          <span className={styles.titles}>
            <h2 id="vp-weight-title" className={styles.title}>
              {fullName(p.name, p.nameHi)}
            </h2>
            <span className={styles.rate}>{formatInr(p.pricePaise)} / kg</span>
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

        <div className={styles.segment2} role="tablist" aria-label="Weight source">
          <span
            className={styles.thumb2}
            style={{ transform: `translateX(${source === 'scale' ? '0%' : '100%'})` }}
          />
          <button
            type="button"
            role="tab"
            aria-selected={source === 'scale'}
            className={source === 'scale' ? styles.segOn : styles.segOff}
            onClick={fromScale}
          >
            <span className={styles.segIcon}>
              <Icon name="scale" />
            </span>
            From scale
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={source === 'manual'}
            className={source === 'manual' ? styles.segOn : styles.segOff}
            onClick={() => {
              ui().patchModal({ source: 'manual', entry: '' });
            }}
          >
            <span className={styles.segIcon}>
              <Icon name="tag" />
            </span>
            Type weight
          </button>
        </div>

        {source === 'scale' ? (
          <div className={styles.scaleWrap}>
            <div className={styles.scaleCard}>
              <div className={styles.scaleTop}>
                <span className={styles.scaleSrc}>
                  <span className={styles.segIcon}>
                    <Icon name="scale" />
                  </span>
                  USB scale · live
                </span>
                <span
                  className={
                    status === 'STEADY'
                      ? styles.stSteady
                      : status === 'SETTLING'
                        ? styles.stSettling
                        : styles.stEmpty
                  }
                >
                  <span className={styles.stDot} />
                  {status}
                </span>
              </div>
              <div className={styles.reading}>
                <span className={status === 'SETTLING' ? styles.weightSettling : styles.weight}>
                  {formatWeight3(net)}
                </span>
                <span className={styles.kg}>kg</span>
              </div>
              <div className={styles.scaleBottom}>
                <span className={styles.tare}>
                  {tare > 0 ? `Tare ${formatWeight3(tare)} kg (bag)` : 'No tare'}
                </span>
                <span className={styles.scaleAmount}>→ {amountText}</span>
              </div>
            </div>
            <div className={styles.scaleButtons}>
              <button
                type="button"
                className={styles.outline}
                aria-keyshortcuts="T"
                onClick={() => {
                  useScaleStore.getState().toggleTare();
                }}
              >
                {tare > 0 ? 'Clear tare' : 'Tare (zero the bag)'}
                <span className={styles.key}>T</span>
              </button>
              <button
                type="button"
                className={styles.outline}
                aria-keyshortcuts="R"
                onClick={reweigh}
              >
                <span className={styles.segIcon}>
                  <Icon name="refresh" />
                </span>
                Weigh again<span className={styles.key}>R</span>
              </button>
            </div>
            <span className={styles.help}>
              {status === 'STEADY'
                ? 'Weight is steady. Press Enter to add it to the bill.'
                : 'Put the item on the scale. The weight comes in by itself. Typing a number switches to manual.'}
            </span>
          </div>
        ) : (
          <div className={styles.manual}>
            <div className={styles.segment3} role="tablist" aria-label="Weight unit">
              <span
                className={styles.thumb3}
                style={{
                  transform: `translateX(${String(MODES.findIndex(([m]) => m === mode) * 100)}%)`,
                }}
              />
              {MODES.map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={m === mode}
                  className={m === mode ? styles.segOn : styles.segOff}
                  onClick={() => {
                    ui().patchModal({ mode: m, entry: '' });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              key={shake}
              className={shake > 0 ? styles.displayShake : styles.display}
              aria-live="polite"
            >
              <span className={styles.entry}>
                {entry === '' ? '0' : entry}
                <span className={styles.suffix}>
                  {' '}
                  {mode === 'kg' ? 'kg' : mode === 'g' ? 'g' : '₹'}
                </span>
              </span>
              <span className={styles.result}>
                → {qtyText} · {amountText}
              </span>
            </div>
            <div className={styles.chips}>
              {CHIPS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={styles.chip}
                  onClick={() => {
                    ui().patchModal({ mode: 'kg', entry: value });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className={styles.keypad}>
              {KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={styles.padKey}
                  aria-label={k === '⌫' ? 'Delete last character' : k}
                  onClick={() => {
                    press(k);
                  }}
                >
                  {k === '⌫' ? <Icon name="backspace" /> : k}
                </button>
              ))}
            </div>
          </div>
        )}

        {hint !== null && (
          <button
            type="button"
            className={styles.notice}
            onClick={() => {
              ui().patchModal({ mode: 'g' });
            }}
          >
            <span className={styles.noticeIcon}>
              <Icon name="alert" />
            </span>
            {hint}
          </button>
        )}
        {warning !== null && (
          <div className={styles.noticeStatic} role="status">
            <span className={styles.noticeIcon}>
              <Icon name="alert" />
            </span>
            {warning}
          </div>
        )}
        <button
          type="button"
          className={ready ? styles.add : styles.addOff}
          disabled={!ready}
          aria-keyshortcuts="Enter"
          onClick={add}
        >
          {addLabel} <span className={styles.addKey}>Enter</span>
        </button>
      </div>
    </>
  );
}
