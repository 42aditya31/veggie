import { amountToQtyMilli, lineAmount } from '@vp/domain';
import type { EntryMode } from '@vp/pos-contracts';

import { parseDecimalToMilli, parseRupeesToPaise } from './typed-entry';

export type WeightSource = 'scale' | 'manual';
export type WeightMode = 'kg' | 'g' | 'amt';

export interface WeightInput {
  source: WeightSource;
  mode: WeightMode;
  entry: string;
  /** The product's current price; the line captures it at Add (W13). */
  pricePaise: number;
  /** `max(0, gross − tare)` from the scale store. */
  netMilli: number;
}

export interface WeightResult {
  qtyMilli: number;
  amountPaise: number;
  entryMode: Exclude<EntryMode, 'count'>;
}

/**
 * The weight modal's result (05 §C.4.2). A ₹ amount becomes a quantity and the line shows the
 * **computed** amount, the one the server will store (OD-34, fixes B1).
 */
export function weightResult(input: WeightInput): WeightResult {
  const { source, mode, entry, pricePaise } = input;
  let qtyMilli: number;
  let entryMode: WeightResult['entryMode'];
  if (source === 'scale') {
    qtyMilli = Math.max(0, input.netMilli);
    entryMode = 'scale';
  } else if (mode === 'amt') {
    const paise = parseRupeesToPaise(entry) ?? 0;
    qtyMilli = pricePaise > 0 ? amountToQtyMilli(paise, pricePaise) : 0;
    entryMode = 'typed_amount';
  } else {
    const milli = parseDecimalToMilli(entry) ?? 0;
    // Grams: the typed value is grams; half up to a whole gram (= one milli-kg).
    qtyMilli = mode === 'g' ? Math.floor((milli + 500) / 1_000) : milli;
    entryMode = 'typed_weight';
  }
  return { qtyMilli, amountPaise: lineAmount(pricePaise, qtyMilli), entryMode };
}
