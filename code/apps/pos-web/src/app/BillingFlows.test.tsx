import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CatalogProduct, CatalogResponse } from '@vp/pos-contracts';
import { catalogFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetCartStore, useCartStore } from '@/features/cart';
import { resetCatalogView } from '@/features/catalog';
import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore, useSessionStore } from '@/features/sign-in';
import { resetScaleStore } from '@/hardware/scale';

import { server } from '../../test/msw-server';
import { renderPos } from '../../test/render';
import { BillingScreen } from './BillingScreen';

const base = catalogFixtures.catalog.products[0];
if (base === undefined) throw new Error('fixture');
const product = (over: Partial<CatalogProduct>): CatalogProduct => ({
  ...base,
  priceChangedAt: null,
  ...over,
});
const catalog: CatalogResponse = {
  ...catalogFixtures.catalog,
  products: [
    product({ id: 1 }), // Tomato ₹40/kg, tracked 18.5 kg, favourite
    product({
      id: 2,
      name: 'Potato',
      nameHi: 'Aloo',
      nameDev: 'आलू',
      pricePaise: 3000,
      onHandMilli: 1500,
    }),
    product({
      id: 3,
      name: 'Ginger',
      nameHi: 'Adrak',
      nameDev: null,
      pricePaise: 12_000,
      trackStock: false,
      onHandMilli: null,
    }),
    product({
      id: 7,
      name: 'Amul Milk',
      nameHi: null,
      nameDev: null,
      unit: 'packet',
      pricePaise: 3400,
      trackStock: false,
      onHandMilli: null,
    }),
    ...catalogFixtures.catalog.products.slice(1), // Coriander, OUT
  ],
};

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  resetCartStore();
  resetCatalogView();
  resetScaleStore();
  useSessionStore.getState().signedIn(9412, 'POS-01');
  useUiStore.getState().toBilling();
  server.use(
    http.get('/api/pos/v1/catalog', () =>
      HttpResponse.json(catalog, { headers: { ETag: '"t1"' } }),
    ),
  );
});

const tile = (name: string) =>
  within(screen.getByRole('region', { name: 'Products' })).getByRole('button', {
    name: new RegExp(`^${name}`),
  });
const bill = () => screen.getByRole('complementary', { name: 'Bill' });

async function ready() {
  const r = renderPos(<BillingScreen />);
  await screen.findByRole('button', { name: /^Tomato/ });
  return r;
}

describe('billing screen (05 §C.3)', () => {
  it('shows favourites first; an OUT product is disabled with its ribbon', async () => {
    await ready();
    expect(screen.getByRole('tab', { name: 'Favourites' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(tile('Tomato')).toHaveTextContent('₹40 / kg');
    expect(tile('Tomato')).toHaveTextContent('18.5 kg');
    await userEvent.click(screen.getByRole('tab', { name: 'Vegetables' }));
    expect(tile('Coriander')).toBeDisabled();
    expect(tile('Coriander')).toHaveTextContent('OUT');
  });

  it('merges a counted product into one line and previews the total', async () => {
    await ready();
    await userEvent.click(screen.getByRole('tab', { name: 'Vegetables' }));
    await userEvent.click(tile('Amul Milk'));
    await userEvent.click(tile('Amul Milk'));
    expect(within(bill()).getByText('1 line')).toBeInTheDocument();
    expect(within(bill()).getByText('2 pkt')).toBeInTheDocument();
    expect(within(bill()).getByText('₹68.00')).toBeInTheDocument();
    expect(within(bill()).getByRole('button', { name: /Add mobile · Pay ₹68/ })).toBeEnabled();
  });

  it('adds a typed weight from the keyboard (05 §C.4)', async () => {
    await ready();
    await userEvent.click(tile('Tomato'));
    const dialog = screen.getByRole('dialog', { name: 'Tomato (Tamatar)' });
    expect(within(dialog).getByRole('tab', { name: /Type weight/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.keyboard('1.25');
    expect(dialog).toHaveTextContent('→ 1.250 kg · ₹50.00');
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(bill()).getByText('1.250 kg')).toBeInTheDocument();
    expect(useCartStore.getState().lines[0]).toMatchObject({
      qtyMilli: 1250,
      entryMode: 'typed_weight',
      unitPricePaise: 4000,
    });
  });

  it('turns a ₹ amount into a quantity with the computed amount (OD-34)', async () => {
    await ready();
    await userEvent.type(screen.getByRole('textbox', { name: 'Search products' }), 'ginger{Enter}');
    const dialog = screen.getByRole('dialog', { name: 'Ginger (Adrak)' });
    await userEvent.click(within(dialog).getByRole('tab', { name: '₹ amount' }));
    await userEvent.keyboard('25');
    expect(
      within(dialog).getByRole('button', { name: /Add to bill · 208 g · ₹24.96/ }),
    ).toBeEnabled();
  });

  it('suggests grams for a big kg entry, and warns before selling past the stock', async () => {
    await ready();
    await userEvent.type(screen.getByRole('textbox', { name: 'Search products' }), 'aloo{Enter}');
    const dialog = screen.getByRole('dialog', { name: 'Potato (Aloo)' });
    await userEvent.keyboard('2');
    expect(dialog).toHaveTextContent(
      'Stock shows 1.5 kg. Sell anyway? Enter adds it and flags a count check.',
    );
    await userEvent.keyboard('50');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Did you mean 250 g? Tap to switch to grams.' }),
    );
    expect(within(dialog).getByRole('tab', { name: 'grams' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(dialog).toHaveTextContent('→ 250 g · ₹7.50');
  });

  it('refuses an empty weight with a shake, and says so when the scale is off', async () => {
    await ready();
    await userEvent.click(tile('Tomato'));
    await userEvent.keyboard('{Enter}');
    expect(useCartStore.getState().lines).toEqual([]);
    await userEvent.click(screen.getByRole('tab', { name: /From scale/ }));
    expect(useUiStore.getState().toastMessage?.text).toBe(
      'Scale is off. Turn it on from the scale button at the top.',
    );
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('search Enter adds only the first match and blurs; Esc clears the search, then the cart', async () => {
    await ready();
    const search = screen.getByRole('textbox', { name: 'Search products' });
    await userEvent.type(search, 'milk{Enter}{Enter}');
    expect(useCartStore.getState().lines.map((l) => l.qtyMilli)).toEqual([1000]);
    expect(search).not.toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(useCartStore.getState().lines).toHaveLength(1);
    await userEvent.keyboard('{Escape}');
    expect(useCartStore.getState().lines).toEqual([]);
  });

  it('Delete removes the selected line', async () => {
    await ready();
    await userEvent.click(tile('Tomato'));
    await userEvent.keyboard('1{Enter}');
    await userEvent.keyboard('{Delete}');
    expect(useCartStore.getState().lines).toEqual([]);
  });

  it('Pay asks for the mobile first, then opens payment with the known customer (05 §C.5)', async () => {
    await ready();
    await userEvent.type(screen.getByRole('textbox', { name: 'Search products' }), 'milk{Enter}');
    await userEvent.keyboard('{F12}');
    const dialog = screen.getByRole('dialog', { name: 'Customer mobile' });
    await userEvent.keyboard('12');
    await userEvent.keyboard('{Enter}');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Clear number' }));
    await userEvent.keyboard('9833344556');
    expect(
      await within(dialog).findByRole('button', { name: /^Use Asha · go to payment/ }),
    ).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Udhaar ₹1,200');
    await userEvent.keyboard('{Enter}');
    expect(useUiStore.getState().panel).toEqual({ kind: 'payment' });
    expect(useCartStore.getState().customer).toEqual({
      mobile: '9833344556',
      name: 'Asha Patil',
      nameKnown: true,
    });
    expect(useUiStore.getState().toastMessage?.text).toBe(
      'Asha Patil · +91 98333 44556 · now take payment',
    );
    // The cart is inert behind the payment panel (PF-OQ-6); Esc goes back.
    expect(within(bill()).getByRole('button', { name: /Clear/ })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(useUiStore.getState().panel).toEqual({ kind: 'none' });
  });

  it('a new number can carry an optional name; digits typed in the name field stay there', async () => {
    server.use(http.get('/api/pos/v1/customers/lookup', () => HttpResponse.json({ items: [] })));
    await ready();
    await userEvent.keyboard('{F4}');
    await userEvent.keyboard('9876501234');
    const name = await screen.findByRole('textbox', { name: 'New customer · name (optional)' });
    await userEvent.type(name, 'Ravi 2');
    expect(name).toHaveValue('Ravi 2');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(useCartStore.getState().customer).toEqual({
        mobile: '9876501234',
        name: 'Ravi 2',
        nameKnown: false,
      });
    });
    expect(
      within(bill()).getByRole('button', { name: /Ravi 2 · 98765 01234/ }),
    ).toBeInTheDocument();
  });

  it('refuses a ₹0 bill before the server sees it (B18)', async () => {
    server.use(
      http.get('/api/pos/v1/catalog', () =>
        HttpResponse.json({
          ...catalog,
          products: [
            product({
              id: 9,
              name: 'Free bag',
              unit: 'piece',
              pricePaise: 0,
              favourite: true,
              trackStock: false,
              onHandMilli: null,
            }),
          ],
        }),
      ),
    );
    renderPos(<BillingScreen />);
    await userEvent.click(await screen.findByRole('button', { name: /^Free bag/ }));
    await userEvent.keyboard('{F12}');
    expect(useUiStore.getState().toastMessage?.text).toBe(
      'Bill total is ₹0. Add an item or remove this one.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
