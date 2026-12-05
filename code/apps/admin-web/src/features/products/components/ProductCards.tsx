import type { CategoriesResponse, ProductUnit } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { Icon, type IconName } from '@vp/ui-tokens/icons';
import { type ReactElement, type ReactNode } from 'react';

import { parseInrInput, unitLabel } from '@/shared/lib/format';
import { ChipGroup, TextField, Toggle } from '@/shared/ui';

import {
  type ProductForm,
  acceptMarginText,
  acceptMoneyText,
  acceptQtyText,
} from '../model/product-form';
import styles from './Products.module.css';

type Category = CategoriesResponse['items'][number];
type Change = (patch: Partial<ProductForm>) => void;

const UNITS: readonly { value: ProductUnit; label: string }[] = [
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'grams (per kg)' },
  { value: 'piece', label: 'piece' },
  { value: 'bunch', label: 'bunch' },
  { value: 'dozen', label: 'dozen' },
  { value: 'packet', label: 'packet' },
];
const QUICK_MARGINS = [20, 30, 40, 50] as const;

/** Applies a typing filter: a refused keystroke keeps the current text. */
const filtered =
  (accept: (text: string) => string | null, apply: (text: string) => void) =>
  (event: { target: { value: string } }) => {
    const next = accept(event.target.value);
    if (next !== null) apply(next);
  };

export function BasicInfoCard({
  form,
  categories,
  onChange,
}: {
  form: ProductForm;
  categories: readonly Category[];
  onChange: Change;
}): ReactElement {
  return (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}>Basic info</h3>
      <TextField
        label="Name"
        value={form.name}
        maxLength={80}
        onChange={(event) => {
          onChange({ name: event.target.value });
        }}
      />
      <TextField
        label="Local name (Hindi)"
        placeholder="e.g. Tamatar"
        value={form.nameHi}
        maxLength={80}
        onChange={(event) => {
          onChange({ nameHi: event.target.value });
        }}
      />
      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>Category</span>
        <ChipGroup
          label="Category"
          value={form.categoryId}
          onChange={(categoryId) => {
            onChange({ categoryId });
          }}
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
        />
      </div>
      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>Sold by</span>
        <ChipGroup
          label="Sold by"
          value={form.unit}
          onChange={(unit) => {
            onChange({ unit });
          }}
          options={UNITS}
        />
      </div>
      <Toggle
        checked={form.favourite}
        label="Show in POS favourites"
        onChange={(favourite) => {
          onChange({ favourite });
        }}
      />
    </section>
  );
}

/** Photos are a v3 placeholder (03 C.7, F17): shown disabled, nothing focusable. */
export function PhotosCard({ icon }: { icon: IconName }): ReactElement {
  return (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}>Photos</h3>
      <div className={styles.photos} aria-hidden="true">
        <div className={styles.drop}>
          <Icon name={icon} />
          <span className={styles.dropText}>
            Drop photo · 1:1 crop
            <br />
            off-white background
          </span>
        </div>
        <div className={styles.slots}>
          <span className={styles.slot} />
          <span className={styles.slot} />
        </div>
      </div>
      <span className={styles.cardSub}>Photos come in a later version.</span>
    </section>
  );
}

export function PricingCard({
  form,
  canPrice,
  price,
  showEarn,
  mrpInvalid,
  onChange,
  children,
}: {
  form: ProductForm;
  canPrice: boolean;
  price: number | null;
  /** Cost and margin are both usable. */
  showEarn: boolean;
  mrpInvalid: boolean;
  onChange: Change;
  /** The form's error line, shown at the foot of this card as the design does. */
  children: ReactNode;
}): ReactElement {
  const unit = unitLabel(form.unit);
  const cost = parseInrInput(form.cost);
  let earn: string;
  if (!canPrice) earn = 'Prices follow the owner’s margin on each day’s cost.';
  else if (showEarn && cost !== null && price !== null) {
    earn = `You earn ${formatInr(price - cost, { decimals: 2 })} per ${unit}.`;
  } else earn = 'Enter the cost and margin to see the price.';

  return (
    <section className={styles.card}>
      <span className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Pricing</h3>
        <span className={styles.cardSub}>
          Set the margin once. Each morning you only enter the cost.
        </span>
      </span>
      {canPrice ? (
        <>
          <TextField
            label={`Today's cost / ${unit}`}
            affix="₹"
            inputMode="decimal"
            autoComplete="off"
            placeholder="What you paid"
            value={form.cost}
            onChange={filtered(acceptMoneyText, (text) => {
              onChange({ cost: text });
            })}
          />
          <TextField
            label="Margin"
            suffix="%"
            inputMode="numeric"
            autoComplete="off"
            value={form.margin}
            onChange={filtered(acceptMarginText, (text) => {
              onChange({ margin: text });
            })}
          />
          <div className={styles.quick}>
            <span className={styles.fieldLabel}>Quick</span>
            {QUICK_MARGINS.map((m) => (
              <button
                key={m}
                type="button"
                className={styles.quickChip}
                aria-pressed={form.margin === String(m)}
                onClick={() => {
                  onChange({ margin: String(m) });
                }}
              >
                {m}%
              </button>
            ))}
          </div>
        </>
      ) : (
        <span className={styles.lockNote}>
          <Icon name="lock" />
          Only the owner can change cost and margin.
        </span>
      )}
      <div className={styles.priceBox}>
        <span className={styles.priceLabel}>Selling price</span>
        <span className={styles.priceValue} data-testid="selling-price">
          {price === null ? '—' : formatInr(price)}
        </span>
      </div>
      <p className={styles.earn}>{earn}</p>
      <TextField
        label="MRP (packed items, optional)"
        affix="₹"
        inputMode="decimal"
        autoComplete="off"
        error={mrpInvalid}
        value={form.mrp}
        onChange={filtered(acceptMoneyText, (text) => {
          onChange({ mrp: text });
        })}
      />
      {children}
    </section>
  );
}

export function TrackStockCard({
  form,
  canStock,
  onChange,
}: {
  form: ProductForm;
  canStock: boolean;
  onChange: Change;
}): ReactElement {
  return (
    <section className={styles.card}>
      <div className={styles.trackHead}>
        <span className={styles.cardHead}>
          <h3 className={styles.cardTitle}>Track stock</h3>
          <span className={styles.cardSub}>Off for loose items you never count</span>
        </span>
        <Toggle
          checked={form.trackStock}
          label=""
          ariaLabel="Track stock"
          onChange={(trackStock) => {
            onChange({ trackStock });
          }}
        />
      </div>
      {form.trackStock && canStock ? (
        <TextField
          label={`In stock (${unitLabel(form.unit)})`}
          inputMode="decimal"
          autoComplete="off"
          value={form.stock}
          onChange={filtered(
            (text) => acceptQtyText(text, form.unit),
            (text) => {
              onChange({ stock: text });
            },
          )}
        />
      ) : null}
    </section>
  );
}
