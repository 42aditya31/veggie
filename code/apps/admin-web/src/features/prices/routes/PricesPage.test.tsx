import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  DailyCostsRequest,
  type DailyCostsPreviewResponse,
  type PricesResponse,
} from '@vp/admin-contracts';
import { authFixtures, productsFixtures } from '@vp/admin-contracts/fixtures';
import { delay, http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';
import { draftsStore } from '../model/drafts-store';

type Row = PricesResponse['items'][number];
const API = '*/api/admin/v1';

const tomato: Row = {
  productId: 1,
  name: 'Tomato',
  nameHi: 'Tamatar',
  nameDev: 'टमाटर',
  unit: 'kg',
  categoryId: 1,
  icon: 'tomato',
  pricePaise: 3_900,
  costPaise: 2_800,
  marginPct: 40,
  trackStock: true,
  onHandMilli: 18_500,
  available: true,
  updatedToday: false,
  priceChangedAt: null,
  version: 1,
};
const onion: Row = {
  ...tomato,
  productId: 2,
  name: 'Onion',
  nameHi: 'Pyaz',
  nameDev: '',
  icon: 'onion',
  costPaise: 2_000,
  pricePaise: 2_800,
  onHandMilli: 2_000,
};
const spinach: Row = {
  ...tomato,
  productId: 3,
  name: 'Spinach',
  nameHi: 'Palak',
  nameDev: 'पालक',
  unit: 'bunch',
  categoryId: 2,
  icon: 'bunch',
  costPaise: 1_000,
  marginPct: 50,
  pricePaise: 1_500,
  trackStock: false,
  onHandMilli: null,
};
const ownerRows = [tomato, onion, spinach];
const managerRows = ownerRows.map(({ costPaise: _c, marginPct: _m, ...row }) => row);

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

function prices(rows: Row[], updatedToday = 0) {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/prices`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      queries.push(params);
      const cat = params.get('categoryId');
      const items = cat === null ? rows : rows.filter((r) => r.categoryId === Number(cat));
      return HttpResponse.json({ items, summary: { updatedToday, total: rows.length } });
    }),
    http.get(`${API}/categories`, () => HttpResponse.json(productsFixtures.categoriesResponse)),
  );
  return queries;
}

/** Server preview: price from the fixture margins (hidden from the Manager) like #10 does. */
function preview(overrides: Partial<DailyCostsPreviewResponse['items'][number]> = {}) {
  const bodies: DailyCostsRequest[] = [];
  server.use(
    http.post(`${API}/prices/daily-costs/preview`, async ({ request }) => {
      const body = DailyCostsRequest.parse(await request.json());
      bodies.push(body);
      const items = body.items.map(({ productId, costPaise }) => {
        const row = ownerRows.find((r) => r.productId === productId) ?? tomato;
        const oldCost = row.costPaise ?? 0;
        const newPrice = 100 * Math.round((costPaise * (100 + (row.marginPct ?? 0))) / 10_000);
        return {
          productId,
          oldCostPaise: oldCost,
          newCostPaise: costPaise,
          counted: costPaise !== oldCost,
          oldPricePaise: row.pricePaise,
          newPricePaise: newPrice,
          priceChanges: newPrice !== row.pricePaise,
          bigChange: 2 * Math.abs(costPaise - oldCost) > oldCost,
          mrpExceeded: false,
          ...overrides,
        };
      });
      return HttpResponse.json({
        items,
        summary: {
          costsEntered: items.filter((i) => i.counted).length,
          pricesChange: items.filter((i) => i.priceChanges).length,
          bigChanges: items.filter((i) => i.bigChange).length,
        },
      } satisfies DailyCostsPreviewResponse);
    }),
  );
  return bodies;
}

const openPrices = async (path = '/prices') => {
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Prices & stock' });
  await screen.findByText('Tomato (Tamatar)');
  return view;
};
const costInput = (name: string) =>
  screen.getByRole('textbox', { name: `Today's cost for ${name}` });
const type = (name: string, value: string) => {
  fireEvent.change(costInput(name), { target: { value } });
};
const bar = () => screen.queryByRole('region', { name: 'Unsaved costs' });

beforeEach(() => {
  draftsStore.clear();
});

describe('Prices & stock — Owner (03 C.6)', () => {
  it('shows the header, the progress and each row as the design lays it out', async () => {
    me('owner');
    prices(ownerRows, 1);
    await openPrices();
    expect(screen.getByText("Enter today's cost. Prices update themselves.")).toBeInTheDocument();
    expect(screen.getByText('1 of 3 products updated today')).toBeInTheDocument();
    for (const step of [
      "Type today's cost",
      'Your margin is added',
      'New price goes live on the POS',
    ]) {
      expect(screen.getByText(step)).toBeInTheDocument();
    }
    expect(screen.getByText('Type the cost, Enter moves down')).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /Tomato \(Tamatar\)/ });
    expect(within(row).getByText('टमाटर · per kg')).toBeInTheDocument();
    expect(within(row).getByText('₹28.00')).toBeInTheDocument();
    expect(within(row).getByText('40%')).toBeInTheDocument();
    expect(within(row).getByText('₹39')).toBeInTheDocument();
    expect(within(row).getByText('18.5 kg')).toBeInTheDocument();
    expect(costInput('Tomato')).toHaveAttribute('placeholder', '28');
    expect(screen.getByRole('row', { name: /Onion \(Pyaz\)/ })).toHaveTextContent('Pyaz · per kg');
    expect(screen.getByRole('switch', { name: 'Spinach in stock' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('marks a changed row with its new price and shows the save bar', async () => {
    me('owner');
    prices(ownerRows);
    await openPrices();
    type('Tomato', '30');
    const row = screen.getByRole('row', { name: /Tomato \(Tamatar\)/ });
    expect(row).toHaveAttribute('data-changed', 'true');
    expect(within(row).getByText('₹42')).toBeInTheDocument();
    expect(within(row).getByText('₹39')).toHaveClass(/was/);
    expect(bar()).toHaveTextContent('1 cost entered · 1 price changes');
  });

  it('ignores the current cost, blanks and junk without an error', async () => {
    me('owner');
    prices(ownerRows);
    await openPrices();
    type('Tomato', '28');
    type('Onion', 'abc');
    expect(bar()).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('flags a big change without blocking it', async () => {
    me('owner');
    prices(ownerRows);
    await openPrices();
    type('Tomato', '50');
    expect(within(bar() ?? document.body).getByText('1 big change')).toBeInTheDocument();
  });

  it('Enter moves to the next cost input and Shift+Enter back', async () => {
    me('owner');
    prices(ownerRows);
    await openPrices();
    costInput('Tomato').focus();
    fireEvent.keyDown(costInput('Tomato'), { key: 'Enter' });
    expect(costInput('Onion')).toHaveFocus();
    fireEvent.keyDown(costInput('Onion'), { key: 'Enter', shiftKey: true });
    expect(costInput('Tomato')).toHaveFocus();
  });

  it('Discard clears every draft', async () => {
    me('owner');
    prices(ownerRows);
    await openPrices();
    type('Tomato', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(bar()).not.toBeInTheDocument();
    expect(costInput('Tomato')).toHaveValue('');
  });

  it('keeps drafts when the category changes', async () => {
    me('owner');
    const queries = prices(ownerRows);
    await openPrices();
    type('Tomato', '30');
    fireEvent.click(await screen.findByRole('radio', { name: 'Leafy' }));
    await waitFor(() => {
      expect(screen.queryByText('Tomato (Tamatar)')).not.toBeInTheDocument();
    });
    expect(queries.at(-1)?.get('categoryId')).toBe('2');
    expect(bar()).toHaveTextContent('1 cost entered');
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(await screen.findByRole('textbox', { name: "Today's cost for Tomato" })).toHaveValue(
      '30',
    );
  });

  it('reviews with the server preview and saves, then toasts and clears', async () => {
    me('owner');
    prices(ownerRows);
    const previewBodies = preview();
    const saves: { body: DailyCostsRequest; key: string | null }[] = [];
    server.use(
      http.post(`${API}/prices/daily-costs`, async ({ request }) => {
        saves.push({
          body: DailyCostsRequest.parse(await request.json()),
          key: request.headers.get('idempotency-key'),
        });
        return HttpResponse.json({
          saved: [{ productId: 1, costPaise: 3_000, pricePaise: 4_200, priceChanged: true }],
          skipped: [],
          summary: { saved: 1, pricesChanged: 1 },
        });
      }),
    );
    const { router } = await openPrices();
    type('Tomato', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Review & save' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Review 1 cost entered · 1 price changes',
    });
    expect(router.state.location.search).toContain('review=1');
    expect(previewBodies.at(-1)).toEqual({ items: [{ productId: 1, costPaise: 3_000 }] });
    expect(await within(dialog).findByText('₹28.00 → ₹30.00')).toBeInTheDocument();
    expect(within(dialog).getByText('₹39 → ₹42')).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Prices are worked out from each product's margin and rounded to the nearest rupee. They go live on the POS straight away. Bills already made keep their price.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save & update prices' }));
    expect(
      await screen.findByText('1 cost saved · new prices live on the POS'),
    ).toBeInTheDocument();
    expect(saves[0]?.body).toEqual({ items: [{ productId: 1, costPaise: 3_000 }] });
    expect(saves[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).not.toContain('review');
    expect(bar()).not.toBeInTheDocument();
  });

  it('"Back to edit" closes the review and keeps the drafts', async () => {
    me('owner');
    prices(ownerRows);
    preview();
    await openPrices();
    type('Tomato', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Review & save' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back to edit' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(costInput('Tomato')).toHaveValue('30');
  });

  it('blocks saving when the preview says a price goes above MRP', async () => {
    me('owner');
    prices(ownerRows);
    preview({ mrpExceeded: true });
    await openPrices();
    type('Tomato', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Review & save' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText('Price goes above MRP. Lower the margin in Products.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Fix the rows marked in red to save.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Save & update prices' })).toBeDisabled();
  });

  it('keeps the review open on PRICE_ABOVE_MRP and marks that row', async () => {
    me('owner');
    prices(ownerRows);
    preview();
    server.use(
      http.post(`${API}/prices/daily-costs`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'PRICE_ABOVE_MRP',
              message: 'Price goes above MRP ₹40. Lower the margin.',
              requestId: 'r',
              details: { productId: 1 },
            },
          },
          { status: 422 },
        ),
      ),
    );
    await openPrices();
    type('Tomato', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Review & save' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Save & update prices' }));
    expect(
      await within(dialog).findByText('Price goes above MRP ₹40. Lower the margin.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Save & update prices' })).toBeDisabled();
  });

  it('flips availability at once and rolls back with the server message on failure', async () => {
    me('owner');
    prices(ownerRows);
    server.use(
      http.put(`${API}/products/3/availability`, async () => {
        await delay(50);
        return HttpResponse.json(
          {
            error: {
              code: 'PRODUCT_TRACKED',
              message: 'Stock is counted for this product. Change it on Stock & wastage.',
              requestId: 'r',
            },
          },
          { status: 409 },
        );
      }),
    );
    await openPrices();
    fireEvent.click(screen.getByRole('switch', { name: 'Spinach in stock' }));
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Spinach in stock' })).toHaveAttribute(
        'aria-checked',
        'false',
      );
    });
    expect(
      await screen.findByText('Stock is counted for this product. Change it on Stock & wastage.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Spinach in stock' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });
  });

  it('"Edit margins" opens the margins drawer on Products', async () => {
    me('owner');
    prices(ownerRows);
    const { router } = await openPrices();
    fireEvent.click(screen.getByRole('button', { name: 'Edit margins' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/products');
    });
    expect(router.state.location.search).toBe('?drawer=margins');
  });

  it('searches on the server', async () => {
    me('owner');
    const queries = prices(ownerRows);
    await openPrices();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a product' }), {
      target: { value: 'tam' },
    });
    await waitFor(() => {
      expect(queries.at(-1)?.get('q')).toBe('tam');
    });
  });

  it('says "No products match." for an empty result', async () => {
    me('owner');
    prices(ownerRows);
    server.use(
      http.get(`${API}/prices`, ({ request }) =>
        new URL(request.url).searchParams.has('q')
          ? HttpResponse.json({ items: [], summary: { updatedToday: 0, total: 3 } })
          : HttpResponse.json({ items: ownerRows, summary: { updatedToday: 0, total: 3 } }),
      ),
    );
    await openPrices('/prices');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a product' }), {
      target: { value: 'zzz' },
    });
    expect(await screen.findByText('No products match.')).toBeInTheDocument();
  });
});

describe('Prices & stock — Manager (cost and margin hidden)', () => {
  it('locks cost and margin, hides the cost in the placeholder', async () => {
    me('manager');
    prices(managerRows);
    await openPrices();
    const row = screen.getByRole('row', { name: /Tomato \(Tamatar\)/ });
    expect(within(row).getAllByRole('img', { name: 'Hidden' })).toHaveLength(2);
    expect(costInput('Tomato')).toHaveAttribute('placeholder', 'Cost');
    expect(row).not.toHaveTextContent('28');
  });

  it('prices a draft through the server preview', async () => {
    me('manager');
    prices(managerRows);
    const bodies = preview();
    await openPrices();
    type('Tomato', '30');
    const row = screen.getByRole('row', { name: /Tomato \(Tamatar\)/ });
    expect(await within(row).findByText('₹42', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(bodies.at(-1)).toEqual({ items: [{ productId: 1, costPaise: 3_000 }] });
    expect(bar()).toHaveTextContent('1 cost entered · 1 price changes');
  });

  it('"Edit margins" says only the owner can change margins', async () => {
    me('manager');
    prices(managerRows);
    const { router } = await openPrices();
    fireEvent.click(screen.getByRole('button', { name: 'Edit margins' }));
    expect(await screen.findByText('Only the owner can change margins')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/prices');
  });
});

describe('route', () => {
  it('reopens the review from ?review=1 once drafts exist', async () => {
    me('owner');
    prices(ownerRows);
    preview();
    draftsStore.set(authFixtures.ownerMe.user.id, 1, '30');
    renderApp('/prices?review=1');
    expect(
      await screen.findByRole('dialog', { name: /Review 1 cost entered/ }),
    ).toBeInTheDocument();
    await act(() => Promise.resolve());
  });
});

describe('review findings (milestone 3 review)', () => {
  it('toasts and clears the drafts even when the refetch shows the saved cost first', async () => {
    me('owner');
    const rows = [...ownerRows];
    prices(rows);
    preview();
    let saved = false;
    server.use(
      // After the save the list refetch lands before the review's own preview refetch.
      http.post(`${API}/prices/daily-costs/preview`, async () => {
        if (saved) await delay(150);
      }),
      http.post(`${API}/prices/daily-costs`, () => {
        saved = true;
        rows[0] = { ...tomato, costPaise: 3_000, pricePaise: 4_200 };
        return HttpResponse.json({
          saved: [{ productId: 1, costPaise: 3_000, pricePaise: 4_200, priceChanged: true }],
          skipped: [],
          summary: { saved: 1, pricesChanged: 1 },
        });
      }),
    );
    const { router } = await openPrices();
    type('Tomato', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Review & save' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('₹39 → ₹42');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save & update prices' }));
    expect(
      await screen.findByText('1 cost saved · new prices live on the POS'),
    ).toBeInTheDocument();
    expect(costInput('Tomato')).toHaveValue('');
    await waitFor(() => {
      expect(router.state.location.search).not.toContain('review');
    });
  });

  it('drops a stale ?review=1 so typing never pops the review open', async () => {
    me('owner');
    prices(ownerRows);
    preview();
    const { router } = await openPrices('/prices?review=1');
    await waitFor(() => {
      expect(router.state.location.search).not.toContain('review');
    });
    costInput('Tomato').focus();
    type('Tomato', '30');
    await act(() => Promise.resolve());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(costInput('Tomato')).toHaveFocus();
  });

  it('a failed toggle rolls back only its own row', async () => {
    me('owner');
    const coriander: Row = { ...spinach, productId: 4, name: 'Coriander', nameHi: 'Dhania' };
    const rows = [...ownerRows, coriander];
    prices(rows);
    server.use(
      http.put(`${API}/products/3/availability`, async () => {
        await delay(80);
        return HttpResponse.json(
          { error: { code: 'PRODUCT_TRACKED', message: 'Nope.', requestId: 'r' } },
          { status: 422 },
        );
      }),
      http.put(`${API}/products/4/availability`, () => {
        rows[3] = { ...coriander, available: false };
        return HttpResponse.json({ productId: 4, available: false });
      }),
    );
    await openPrices();
    fireEvent.click(screen.getByRole('switch', { name: 'Spinach in stock' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Coriander in stock' }));
    expect(await screen.findByText('Nope.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Spinach in stock' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });
    expect(screen.getByRole('switch', { name: 'Coriander in stock' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('never shows the Manager a preview price for a cost they have since changed', async () => {
    me('manager');
    prices(managerRows);
    preview();
    await openPrices();
    type('Tomato', '30');
    const row = screen.getByRole('row', { name: /Tomato \(Tamatar\)/ });
    expect(await within(row).findByText('₹42', {}, { timeout: 2000 })).toBeInTheDocument();
    type('Tomato', '31');
    expect(within(row).queryByText('₹42')).not.toBeInTheDocument();
  });

  it('asks before the tab closes while drafts exist', async () => {
    me('owner');
    prices(ownerRows);
    await openPrices();
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
    type('Tomato', '30');
    const guarded = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(guarded);
    expect(guarded.defaultPrevented).toBe(true);
  });

  it('shows the Manager a locked cost column in the review', async () => {
    me('manager');
    prices(managerRows);
    preview({ oldCostPaise: undefined, newCostPaise: undefined });
    await openPrices();
    type('Tomato', '30');
    fireEvent.click(await screen.findByRole('button', { name: 'Review & save' }));
    const dialog = await screen.findByRole('dialog', { name: /Review 1 cost entered/ });
    expect(await within(dialog).findByText('₹39 → ₹42')).toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: 'Hidden' })).toBeInTheDocument();
    expect(within(dialog).queryByText(/₹28\.00/)).not.toBeInTheDocument();
  });

  it('toasts the server message when a reviewed product was removed', async () => {
    me('owner');
    prices(ownerRows);
    preview();
    server.use(
      http.post(`${API}/prices/daily-costs`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'PRODUCT_ARCHIVED',
              message: 'This product was removed from the list.',
              requestId: 'r',
            },
          },
          { status: 409 },
        ),
      ),
    );
    await openPrices();
    type('Tomato', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Review & save' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('₹39 → ₹42');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save & update prices' }));
    expect(await screen.findByText('This product was removed from the list.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('says "No changes to save" and drops the drafts when nothing was saved', async () => {
    me('owner');
    prices(ownerRows);
    preview();
    server.use(
      http.post(`${API}/prices/daily-costs`, () =>
        HttpResponse.json({ saved: [], skipped: [1], summary: { saved: 0, pricesChanged: 0 } }),
      ),
    );
    await openPrices();
    type('Tomato', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Review & save' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('₹39 → ₹42');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save & update prices' }));
    expect(await screen.findByText('No changes to save')).toBeInTheDocument();
    expect(costInput('Tomato')).toHaveValue('');
  });

  it('tells the Manager prices are checked at review when the live preview fails', async () => {
    me('manager');
    prices(managerRows);
    server.use(
      http.post(`${API}/prices/daily-costs/preview`, () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'x', requestId: 'r' } },
          { status: 500 },
        ),
      ),
    );
    await openPrices();
    type('Tomato', '30');
    expect(
      await screen.findByText('Prices are checked when you review.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
  });

  it('Enter on the last cost input stays put', async () => {
    me('owner');
    prices(ownerRows);
    await openPrices();
    costInput('Spinach').focus();
    fireEvent.keyDown(costInput('Spinach'), { key: 'Enter' });
    expect(costInput('Spinach')).toHaveFocus();
  });
});
