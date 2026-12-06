import type { CatalogProduct } from '@vp/pos-contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetCartStore, selectQtyInCart, selectTotals, useCartStore } from './cart-store';

const product = (over: Partial<CatalogProduct>): CatalogProduct => ({
  id: 1,
  name: 'Tomato',
  nameHi: 'Tamatar',
  nameDev: null,
  categoryId: 1,
  unit: 'kg',
  pricePaise: 4000,
  trackStock: true,
  available: true,
  favourite: true,
  icon: null,
  priceChangedAt: null,
  onHandMilli: 18_500,
  out: false,
  ...over,
});
const milk = product({ id: 7, name: 'Milk', nameHi: null, unit: 'packet', pricePaise: 3400 });
const tomato = product({});
const cart = () => useCartStore.getState();

beforeEach(() => {
  resetCartStore();
});

describe('cart store (05 §B.5.2)', () => {
  it('merges counted items into one line and selects it (F7)', () => {
    cart().addCounted(milk);
    cart().addCounted(milk);
    expect(cart().lines).toHaveLength(1);
    expect(cart().lines[0]).toMatchObject({
      productId: 7,
      qtyMilli: 2000,
      entryMode: 'count',
      unitPricePaise: 3400,
    });
    expect(cart().selectedKey).toBe(cart().lines[0]?.key);
  });

  it('adds every weighed entry as a new line (D4) and selects it', () => {
    cart().addWeighed(tomato, 1250, 'typed_weight');
    cart().addWeighed(tomato, 500, 'scale');
    expect(cart().lines.map((l) => l.qtyMilli)).toEqual([1250, 500]);
    expect(cart().selectedKey).toBe(cart().lines[1]?.key);
  });

  it('keeps the price captured when the line was added (W13)', () => {
    cart().addCounted(milk);
    cart().addCounted({ ...milk, pricePaise: 3600 });
    expect(cart().lines[0]?.unitPricePaise).toBe(3400);
  });

  it('removes the selected line and clears the selection', () => {
    cart().addCounted(milk);
    cart().addWeighed(tomato, 1000, 'scale');
    cart().removeSelected();
    expect(cart().lines.map((l) => l.productId)).toEqual([7]);
    expect(cart().selectedKey).toBeNull();
  });

  it('Clear keeps the customer; New bill and sign-in drop it too', () => {
    cart().addCounted(milk);
    cart().setCustomer({ mobile: '9833344556', name: 'Asha Patil', nameKnown: true });
    cart().clearLines();
    expect(cart().lines).toEqual([]);
    expect(cart().customer?.mobile).toBe('9833344556');
    cart().addCounted(milk);
    cart().resetForNewBill();
    expect(cart()).toMatchObject({ lines: [], customer: null, selectedKey: null });
    cart().setCustomer({ mobile: '9833344556', name: null, nameKnown: false });
    cart().resetForSignIn();
    expect(cart().customer).toBeNull();
  });

  it('previews totals with @vp/domain: line amounts, round off, total', () => {
    cart().addWeighed(tomato, 1235, 'scale'); // ₹49.40
    cart().addCounted(milk); // ₹34.00
    expect(selectTotals(cart())).toEqual({
      subtotalPaise: 8340,
      roundOffPaise: -40,
      totalPaise: 8300,
    });
  });

  it('knows how much of a product is already in the cart', () => {
    cart().addWeighed(tomato, 500, 'scale');
    cart().addWeighed(tomato, 250, 'typed_weight');
    expect(selectQtyInCart(cart(), 1)).toBe(750);
    expect(selectQtyInCart(cart(), 99)).toBe(0);
  });
});
