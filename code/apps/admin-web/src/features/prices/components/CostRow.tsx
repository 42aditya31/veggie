import type { PricesResponse } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { Icon, iconNames, type IconName } from '@vp/ui-tokens/icons';
import { type CSSProperties, type KeyboardEvent, type ReactElement } from 'react';

import { formatQty, unitLabel } from '@/shared/lib/format';
import { LockedValue, Spinner, Toggle } from '@/shared/ui';

import type { PriceEdit } from '../model/edits';
import styles from './Prices.module.css';

type Row = PricesResponse['items'][number];

const LOW_STOCK_MILLI = 3_000;
const isIconName = (name: string): name is IconName =>
  (iconNames as readonly string[]).includes(name);

interface CostRowProps {
  row: Row;
  draft: string;
  edit: PriceEdit | undefined;
  /** Manager: a draft waiting for the server preview. */
  pricing: boolean;
  canToggle: boolean;
  flash: CSSProperties | undefined;
  onDraft: (text: string) => void;
  onToggle: (available: boolean) => void;
  onEnter: (event: KeyboardEvent<HTMLInputElement>) => void;
}

export function CostRow({
  row,
  draft,
  edit,
  pricing,
  canToggle,
  flash,
  onDraft,
  onToggle,
  onEnter,
}: CostRowProps): ReactElement {
  const display = row.nameHi === '' ? row.name : `${row.name} (${row.nameHi})`;
  const local = row.nameDev === '' ? row.nameHi : row.nameDev;
  const canSeeCost = row.costPaise !== undefined && row.marginPct !== undefined;
  const changed = edit !== undefined;
  let stockClass = styles.stock;
  if (row.onHandMilli !== null && row.onHandMilli <= 0)
    stockClass = `${styles.stock} ${styles.out}`;
  else if (row.onHandMilli !== null && row.onHandMilli <= LOW_STOCK_MILLI)
    stockClass = `${styles.stock} ${styles.low}`;

  return (
    <div role="row" className={styles.row} data-changed={changed} style={flash}>
      <span role="cell" className={styles.product}>
        <span className={styles.productIcon} aria-hidden="true">
          <Icon name={isIconName(row.icon) ? row.icon : 'leaf'} />
        </span>
        <span className={styles.names}>
          <span className={styles.name}>{display}</span>
          <span className={styles.local}>
            {local === '' ? '' : `${local} · `}per {unitLabel(row.unit)}
          </span>
        </span>
      </span>
      <span role="cell" className={styles.lastCost}>
        {row.costPaise === undefined ? <LockedValue /> : formatInr(row.costPaise, { decimals: 2 })}
      </span>
      <span role="cell">
        <label className={styles.costField} data-changed={changed}>
          <span className={styles.rupee} aria-hidden="true">
            ₹
          </span>
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            data-cost-input
            className={styles.costInput}
            aria-label={`Today's cost for ${row.name}`}
            placeholder={
              canSeeCost && row.costPaise !== undefined ? String(row.costPaise / 100) : 'Cost'
            }
            value={draft}
            onChange={(event) => {
              onDraft(event.target.value);
            }}
            onKeyDown={onEnter}
          />
        </label>
      </span>
      <span role="cell" className={styles.margin}>
        {row.marginPct === undefined ? <LockedValue /> : `${String(row.marginPct)}%`}
      </span>
      <span role="cell" className={styles.price}>
        {edit?.priceChanges === true ? (
          <>
            <span className={styles.newPrice}>{formatInr(edit.newPricePaise)}</span>
            <span className={styles.was}>{formatInr(row.pricePaise)}</span>
          </>
        ) : (
          <span className={styles.currentPrice}>
            {pricing ? <Spinner size={16} /> : null}
            {formatInr(row.pricePaise)}
          </span>
        )}
      </span>
      <span role="cell" className={styles.stockCell}>
        {row.trackStock ? (
          <span className={stockClass}>{formatQty(row.onHandMilli ?? 0, row.unit)}</span>
        ) : (
          <Toggle
            checked={row.available}
            label={row.available ? 'In stock' : 'Out'}
            ariaLabel={`${row.name} in stock`}
            disabled={!canToggle}
            onChange={onToggle}
          />
        )}
      </span>
    </div>
  );
}
