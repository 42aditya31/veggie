import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CatalogResponse } from '@vp/pos-contracts';
import { catalogFixtures, salesFixtures, deviceFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetCartStore, useCartStore } from '@/features/cart';
import { resetCatalogView } from '@/features/catalog';
import { resetPaymentStore } from '@/features/payment';
import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore, useSessionStore } from '@/features/sign-in';
import { deviceKeys } from '@/shared/api/query-keys';

import { server } from '../../test/msw-server';
import { renderPos } from '../../test/render';
import { BillingScreen } from './BillingScreen';

const base = catalogFixtures.catalog.products[0];
if (base === undefined) throw new Error('fixture');
const catalog: CatalogResponse = {
  ...catalogFixtures.catalog,
  products: [
    {
      ...base,
      id: 7,
      name: 'Amul Milk',
      nameHi: null,
      nameDev: null,
      unit: 'packet',
      pricePaise: 6000,
      trackStock: false,
      onHandMilli: null,
      priceChangedAt: null,
    },
  ],
};
const bodies: unknown[] = [];

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  resetCartStore();
  resetCatalogView();
  resetPaymentStore();
  bodies.length = 0;
  useSessionStore.getState().signedIn(9412, 'POS-01');
  useUiStore.getState().toBilling();
  server.use(
    http.get('/api/pos/v1/catalog', () => HttpResponse.json(catalog)),
    http.post('/api/pos/v1/sales', async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json(salesFixtures.created, { status: 201 });
    }),
  );
});

async function billWithCustomer() {
  const r = renderPos(<BillingScreen />);
  r.client.setQueryData(deviceKeys.config, deviceFixtures.config);
  const milk = await screen.findByRole('button', { name: /^Amul Milk/ });
  await userEvent.click(milk);
  await userEvent.click(milk); // ₹120
  useCartStore
    .getState()
    .setCustomer({ mobile: '9833344556', name: 'Asha Patil', nameKnown: true });
  await userEvent.keyboard('{F12}');
  return { r, panel: await screen.findByRole('region', { name: 'Payment' }) };
}

describe('payment panel (05 §C.6)', () => {
  it('cash: still due, then the return, then complete', async () => {
    const { panel } = await billWithCustomer();
    expect(panel).toHaveTextContent('₹120');
    expect(within(panel).getByText('Still due').nextSibling).toHaveTextContent('₹120');
    expect(within(panel).getByRole('button', { name: /Cash received · Complete/ })).toBeDisabled();
    expect(
      within(panel).getByRole('button', { name: /Asha Patil · \+91 98333 44556 · change/ }),
    ).toBeInTheDocument();
    await userEvent.keyboard('2');
    await userEvent.keyboard('00');
    expect(within(panel).getByText('Return').nextSibling).toHaveTextContent('₹80');
    await userEvent.keyboard('{Enter}');
    const overlay = await screen.findByRole('dialog', { name: 'Sale complete' });
    expect(bodies[0]).toMatchObject({
      payment: { mode: 'cash', cashTenderedPaise: 20_000 },
      expectedTotalPaise: 12_000,
      delivery: 'print',
    });
    // The overlay shows the server's numbers, not the cart's.
    expect(overlay).toHaveTextContent(
      `₹${String(salesFixtures.created.totalPaise / 100)} received`,
    );
    expect(overlay).toHaveTextContent(salesFixtures.created.billNo);
    expect(overlay).toHaveTextContent('Bill printed · 80 mm printer');
    await waitFor(() => {
      expect(overlay).toHaveTextContent('PRINTED');
    });
  });

  it('Exact fills the total; Enter while short only bops', async () => {
    const { panel } = await billWithCustomer();
    await userEvent.keyboard('5{Enter}');
    expect(bodies).toHaveLength(0);
    await userEvent.click(within(panel).getByRole('button', { name: 'Exact' }));
    expect(within(panel).getByText('Return').nextSibling).toHaveTextContent('₹0');
  });

  it('UPI: the amount and the shop UPI ID in the QR area; Payment received completes', async () => {
    const { panel } = await billWithCustomer();
    await userEvent.keyboard('{Alt>}2{/Alt}');
    expect(within(panel).getByRole('img', { name: 'UPI QR for ₹120' })).toHaveTextContent(
      'veggiepoint@okaxis',
    );
    expect(panel).toHaveTextContent('veggiepoint@okaxis · Scan with any UPI app');
    await userEvent.click(within(panel).getByRole('button', { name: /Payment received/ }));
    await screen.findByRole('dialog', { name: 'Sale complete' });
    expect(bodies[0]).toMatchObject({ payment: { mode: 'upi' } });
  });

  it('Cash + UPI: the cash part is capped and UPI takes the rest', async () => {
    const { panel } = await billWithCustomer();
    await userEvent.keyboard('{Alt>}3{/Alt}');
    await userEvent.click(within(panel).getByRole('button', { name: 'Cash ₹100' }));
    expect(panel).toHaveTextContent('Balanced · cash + UPI = ₹120');
    expect(within(panel).getByLabelText('Cash part')).toHaveValue('₹100');
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Sale complete' });
    expect(bodies[0]).toMatchObject({ payment: { mode: 'split', cashPaise: 10_000 } });
  });

  it('Esc goes back to billing with the bill intact', async () => {
    await billWithCustomer();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Payment' })).not.toBeInTheDocument();
    expect(useCartStore.getState().lines).toHaveLength(1);
  });
});

describe('sale complete (05 §C.7)', () => {
  it('starts the new bill by itself after 3.2 s: lines and customer go', async () => {
    await billWithCustomer();
    await userEvent.keyboard('{Alt>}2{/Alt}{Enter}');
    await screen.findByRole('dialog', { name: 'Sale complete' });
    await waitFor(
      () => {
        expect(screen.queryByRole('dialog', { name: 'Sale complete' })).not.toBeInTheDocument();
      },
      { timeout: 5_000 },
    );
    expect(useCartStore.getState()).toMatchObject({ lines: [], customer: null });
  }, 10_000);

  it('any key starts a new bill: lines and customer go', async () => {
    await billWithCustomer();
    await userEvent.keyboard('{Alt>}2{/Alt}{Enter}');
    await screen.findByRole('dialog', { name: 'Sale complete' });
    await userEvent.keyboard('x');
    expect(screen.queryByRole('dialog', { name: 'Sale complete' })).not.toBeInTheDocument();
    expect(useCartStore.getState()).toMatchObject({ lines: [], customer: null });
  });

  it('Print again after a good print reprints a DUPLICATE through the server and holds the overlay', async () => {
    let reprints = 0;
    server.use(
      http.post('/api/pos/v1/bills/:billNo/reprints', () => {
        reprints += 1;
        return HttpResponse.json(
          { bill: salesFixtures.created, duplicate: true, reprintedAt: '2026-12-06T10:00:00.000Z' },
          { status: 201 },
        );
      }),
    );
    await billWithCustomer();
    await userEvent.keyboard('{Alt>}2{/Alt}{Enter}');
    const overlay = await screen.findByRole('dialog', { name: 'Sale complete' });
    await waitFor(() => {
      expect(overlay).toHaveTextContent('PRINTED');
    });
    await userEvent.click(within(overlay).getByRole('button', { name: 'Print again' }));
    await waitFor(() => {
      expect(useUiStore.getState().toastMessage?.text).toBe(
        `Reprinted ${salesFixtures.created.billNo} · marked DUPLICATE`,
      );
    });
    expect(reprints).toBe(1);
    expect(overlay).toHaveTextContent('Press any key for a new bill');
  });
});
