import type { CreateSaleRequest } from '@vp/pos-contracts';
import { AppError } from '@vp/server-core';
import { describe, expect, it } from 'vitest';

import { buildSale, type SaleProduct } from '@/modules/sales/sale-builder';

/** 06 §C.7 steps 1–9 without a database (F.8). */
const product = (
  p: Partial<SaleProduct> & Pick<SaleProduct, 'id' | 'name' | 'unit'>,
): SaleProduct => ({
  nameHi: '',
  pricePaise: 4000,
  trackStock: false,
  available: true,
  archived: false,
  ...p,
});
const TOMATO = product({ id: 1, name: 'Tomato', nameHi: 'Tamatar', unit: 'kg', trackStock: true });
const BANANA = product({ id: 2, name: 'Banana', unit: 'dozen', pricePaise: 6000 });
const CORIANDER = product({
  id: 3,
  name: 'Coriander',
  unit: 'bunch',
  pricePaise: 1000,
  available: false,
});
const OLD = product({ id: 4, name: 'Old', unit: 'piece', archived: true });
const ONION = product({ id: 5, name: 'Onion', unit: 'kg', trackStock: true, available: false });
const PRODUCTS = new Map([TOMATO, BANANA, CORIANDER, OLD, ONION].map((p) => [p.id, p]));
const anyPrice = () => true;

type Line = CreateSaleRequest['lines'][number];
const scale = (productId: number, qtyMilli: number, unitPricePaise = 4000): Line => ({
  productId,
  qtyMilli,
  unitPricePaise,
  entryMode: 'scale',
});
const sale = (
  lines: Line[],
  expectedTotalPaise: number,
  payment: CreateSaleRequest['payment'] = { mode: 'upi' },
): CreateSaleRequest => ({
  txn: 'POS-01-abc123-0001',
  lines,
  payment,
  expectedTotalPaise,
  customer: { mobile: '9833344556' },
  delivery: 'print',
});

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  throw new Error('expected an AppError');
}

describe('buildSale: lines and totals', () => {
  it('prices a weighed line and pays it in cash with change', () => {
    const plan = buildSale(
      sale([scale(1, 1250)], 5000, { mode: 'cash', cashTenderedPaise: 10_000 }),
      PRODUCTS,
      anyPrice,
    );
    expect(plan.lines).toEqual([
      {
        lineNo: 1,
        productId: 1,
        name: 'Tomato',
        nameHi: 'Tamatar',
        unit: 'kg',
        unitPricePaise: 4000,
        qtyMilli: 1250,
        amountPaise: 5000,
        entryMode: 'scale',
      },
    ]);
    expect(plan).toMatchObject({ subtotalPaise: 5000, roundOffPaise: 0, totalPaise: 5000 });
    expect(plan.payments).toEqual([
      { mode: 'cash', amountPaise: 5000, tenderedPaise: 10_000, changePaise: 5000 },
    ]);
    expect(plan.stockDeltas).toEqual([{ productId: 1, deltaMilli: -1250 }]);
  });

  it('rounds the total half up to the rupee', () => {
    // ₹27/kg × 0.5 kg = ₹13.50 → ₹14, round off +₹0.50.
    expect(buildSale(sale([scale(1, 500, 2700)], 1400), PRODUCTS, anyPrice)).toMatchObject({
      subtotalPaise: 1350,
      roundOffPaise: 50,
      totalPaise: 1400,
    });
    // ₹40/kg × 0.333 kg = ₹13.32 → ₹13, round off −₹0.32.
    expect(buildSale(sale([scale(1, 333)], 1300), PRODUCTS, anyPrice)).toMatchObject({
      subtotalPaise: 1332,
      roundOffPaise: -32,
      totalPaise: 1300,
    });
  });

  it('accepts a typed_amount line (the quantity the typed amount buys)', () => {
    const plan = buildSale(
      sale(
        [{ productId: 1, qtyMilli: 500, unitPricePaise: 4000, entryMode: 'typed_amount' }],
        2000,
      ),
      PRODUCTS,
      anyPrice,
    );
    expect(plan.lines[0]).toMatchObject({
      entryMode: 'typed_amount',
      qtyMilli: 500,
      amountPaise: 2000,
    });
  });

  it('numbers lines from 1, sums stock per tracked product, skips untracked ones', () => {
    const plan = buildSale(
      sale(
        [
          scale(1, 1000),
          { productId: 2, qtyMilli: 1000, unitPricePaise: 6000, entryMode: 'count' },
          scale(1, 250),
        ],
        11_000,
      ),
      PRODUCTS,
      anyPrice,
    );
    expect(plan.lines.map((l) => l.lineNo)).toEqual([1, 2, 3]);
    expect(plan.lines[1]?.nameHi).toBeNull();
    expect(plan.stockDeltas).toEqual([{ productId: 1, deltaMilli: -1250 }]);
  });

  it('never refuses a tracked product for stock, even when marked unavailable (F7)', () => {
    expect(buildSale(sale([scale(5, 1000)], 4000), PRODUCTS, anyPrice).totalPaise).toBe(4000);
  });
});

describe('buildSale: payments', () => {
  const one = [scale(1, 1250)];
  it('UPI pays the whole total', () => {
    expect(buildSale(sale(one, 5000), PRODUCTS, anyPrice).payments).toEqual([
      { mode: 'upi', amountPaise: 5000, tenderedPaise: null, changePaise: null },
    ]);
  });

  it('split pays cash then UPI', () => {
    const plan = buildSale(sale(one, 5000, { mode: 'split', cashPaise: 2000 }), PRODUCTS, anyPrice);
    expect(plan.payments.map((p) => [p.mode, p.amountPaise])).toEqual([
      ['cash', 2000],
      ['upi', 3000],
    ]);
  });

  it('split with 0 cash is all UPI, split with all cash is all cash', () => {
    const allUpi = buildSale(sale(one, 5000, { mode: 'split', cashPaise: 0 }), PRODUCTS, anyPrice);
    expect(allUpi.payments.map((p) => [p.mode, p.amountPaise])).toEqual([['upi', 5000]]);
    const allCash = buildSale(
      sale(one, 5000, { mode: 'split', cashPaise: 5000 }),
      PRODUCTS,
      anyPrice,
    );
    expect(allCash.payments.map((p) => [p.mode, p.amountPaise])).toEqual([['cash', 5000]]);
  });

  it('refuses cash short of the total and split cash above it', () => {
    expect(
      codeOf(() =>
        buildSale(sale(one, 5000, { mode: 'cash', cashTenderedPaise: 4999 }), PRODUCTS, anyPrice),
      ),
    ).toBe('PAYMENT_MISMATCH');
    expect(
      codeOf(() =>
        buildSale(sale(one, 5000, { mode: 'split', cashPaise: 5001 }), PRODUCTS, anyPrice),
      ),
    ).toBe('PAYMENT_MISMATCH');
  });
});

describe('buildSale: refusals, in the spec order', () => {
  it('a unit and entry mode that do not match', () => {
    const counted = (qtyMilli: number, entryMode: Line['entryMode'] = 'count'): Line => ({
      productId: 2,
      qtyMilli,
      unitPricePaise: 6000,
      entryMode,
    });
    expect(codeOf(() => buildSale(sale([counted(1500)], 9000), PRODUCTS, anyPrice))).toBe(
      'VALIDATION_FAILED',
    );
    expect(codeOf(() => buildSale(sale([counted(1000, 'scale')], 6000), PRODUCTS, anyPrice))).toBe(
      'VALIDATION_FAILED',
    );
    expect(
      codeOf(() =>
        buildSale(
          sale([{ productId: 1, qtyMilli: 1000, unitPricePaise: 4000, entryMode: 'count' }], 4000),
          PRODUCTS,
          anyPrice,
        ),
      ),
    ).toBe('VALIDATION_FAILED');
  });

  it('an unknown product', () => {
    expect(codeOf(() => buildSale(sale([scale(99, 1000)], 4000), PRODUCTS, anyPrice))).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('an archived product or an untracked one marked OUT', () => {
    const bunch: Line = { productId: 3, qtyMilli: 1000, unitPricePaise: 1000, entryMode: 'count' };
    expect(codeOf(() => buildSale(sale([bunch], 1000), PRODUCTS, anyPrice))).toBe(
      'PRODUCT_UNAVAILABLE',
    );
    const piece: Line = { productId: 4, qtyMilli: 1000, unitPricePaise: 4000, entryMode: 'count' };
    expect(codeOf(() => buildSale(sale([piece], 4000), PRODUCTS, anyPrice))).toBe(
      'PRODUCT_UNAVAILABLE',
    );
  });

  it('a price outside the F5 window', () => {
    expect(codeOf(() => buildSale(sale([scale(1, 1000)], 4000), PRODUCTS, () => false))).toBe(
      'PRICE_CHANGED',
    );
  });

  it('a ₹0 bill (PB-OQ-6)', () => {
    // ₹40/kg × 1 g = 4 paise → ₹0.
    expect(codeOf(() => buildSale(sale([scale(1, 1)], 0), PRODUCTS, anyPrice))).toBe(
      'BILL_TOTAL_ZERO',
    );
  });

  it('a total that differs from what the customer was shown', () => {
    expect(codeOf(() => buildSale(sale([scale(1, 1250)], 5100), PRODUCTS, anyPrice))).toBe(
      'PAYMENT_MISMATCH',
    );
  });
});
