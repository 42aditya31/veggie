import { billTotals, lineAmount } from '@vp/domain';
import {
  type CreateSaleRequest,
  type EntryMode,
  type Unit,
  WEIGHED_UNITS,
} from '@vp/pos-contracts';

import type { StockDelta } from '@/modules/stock/stock.repository';
import {
  billTotalZero,
  fieldInvalid,
  paymentMismatch,
  priceChanged,
  productUnavailable,
} from '@/shared/errors';

/** A product as the sale needs it, read without locks (06 §E.2). */
export interface SaleProduct {
  id: number;
  name: string;
  nameHi: string;
  unit: Unit;
  pricePaise: number;
  trackStock: boolean;
  available: boolean;
  archived: boolean;
}

export interface PlannedLine {
  lineNo: number;
  productId: number;
  name: string;
  nameHi: string | null;
  unit: Unit;
  unitPricePaise: number;
  qtyMilli: number;
  amountPaise: number;
  entryMode: EntryMode;
}

export interface PlannedPayment {
  mode: 'cash' | 'upi';
  amountPaise: number;
  tenderedPaise: number | null;
  changePaise: number | null;
}

export interface SalePlan {
  lines: PlannedLine[];
  subtotalPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  payments: PlannedPayment[];
  stockDeltas: StockDelta[];
}

const ITEMS_MESSAGE = 'Something is wrong with this bill. Check the items.';
const WEIGHED_MODES: readonly EntryMode[] = ['scale', 'typed_weight', 'typed_amount'];

/**
 * The sale's lines, totals, payments and stock changes (06 §C.7 steps 1–9), in that order. Pure:
 * `priceOk` says, per product and captured price, whether the F5 window accepts it.
 */
export function buildSale(
  input: CreateSaleRequest,
  products: ReadonlyMap<number, SaleProduct>,
  priceOk: (productId: number, unitPricePaise: number) => boolean,
): SalePlan {
  // 1. Unit / entry mode.
  for (const [i, line] of input.lines.entries()) {
    const product = products.get(line.productId);
    if (!product) continue;
    const weighed = WEIGHED_UNITS.includes(product.unit);
    const consistent = weighed
      ? WEIGHED_MODES.includes(line.entryMode)
      : line.entryMode === 'count' && line.qtyMilli % 1000 === 0;
    if (!consistent) throw fieldInvalid(`lines.${String(i)}.qtyMilli`, ITEMS_MESSAGE);
  }
  // 2–3. Exists, not archived, not OUT. Tracked products are never refused for stock (F7).
  for (const [i, line] of input.lines.entries()) {
    const product = products.get(line.productId);
    if (!product) throw fieldInvalid(`lines.${String(i)}.productId`, ITEMS_MESSAGE);
    if (product.archived || (!product.trackStock && !product.available)) {
      throw productUnavailable(product.name, product.id);
    }
  }
  // 4. Price capture (F5).
  for (const line of input.lines) {
    const product = products.get(line.productId);
    if (product && !priceOk(line.productId, line.unitPricePaise)) {
      throw priceChanged(product.name, product.id, product.pricePaise);
    }
  }

  // 5. Amounts and totals, the server's own.
  const lines = input.lines.map((line, i): PlannedLine => {
    const product = products.get(line.productId);
    if (!product) throw fieldInvalid(`lines.${String(i)}.productId`, ITEMS_MESSAGE);
    return {
      lineNo: i + 1,
      productId: product.id,
      name: product.name,
      nameHi: product.nameHi === '' ? null : product.nameHi,
      unit: product.unit,
      unitPricePaise: line.unitPricePaise,
      qtyMilli: line.qtyMilli,
      amountPaise: lineAmount(line.unitPricePaise, line.qtyMilli),
      entryMode: line.entryMode,
    };
  });
  const totals = billTotals(lines.map((l) => l.amountPaise));

  // 6. A ₹0 bill cannot carry a payment (PB-OQ-6).
  if (totals.totalPaise === 0) throw billTotalZero();
  // 7. What the customer was shown.
  if (totals.totalPaise !== input.expectedTotalPaise) throw paymentMismatch(totals.totalPaise);

  // 8. Payment rows.
  const total = totals.totalPaise;
  const payment = input.payment;
  let payments: PlannedPayment[];
  if (payment.mode === 'cash') {
    if (payment.cashTenderedPaise < total) throw paymentMismatch(total);
    payments = [
      {
        mode: 'cash',
        amountPaise: total,
        tenderedPaise: payment.cashTenderedPaise,
        changePaise: payment.cashTenderedPaise - total,
      },
    ];
  } else if (payment.mode === 'upi') {
    payments = [{ mode: 'upi', amountPaise: total, tenderedPaise: null, changePaise: null }];
  } else {
    if (payment.cashPaise > total) throw paymentMismatch(total);
    payments = [
      {
        mode: 'cash' as const,
        amountPaise: payment.cashPaise,
        tenderedPaise: null,
        changePaise: null,
      },
      {
        mode: 'upi' as const,
        amountPaise: total - payment.cashPaise,
        tenderedPaise: null,
        changePaise: null,
      },
    ].filter((p) => p.amountPaise > 0);
  }

  // 9. Stock: tracked products only, summed per product.
  const deltas = new Map<number, number>();
  for (const line of lines) {
    if (products.get(line.productId)?.trackStock !== true) continue;
    deltas.set(line.productId, (deltas.get(line.productId) ?? 0) - line.qtyMilli);
  }

  return {
    lines,
    ...totals,
    payments,
    stockDeltas: [...deltas].map(([productId, deltaMilli]) => ({ productId, deltaMilli })),
  };
}
