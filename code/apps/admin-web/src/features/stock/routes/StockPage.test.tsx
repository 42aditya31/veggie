import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  CountStockRequest,
  ReceiveStockRequest,
  RecordWastageRequest,
  type MismatchesResponse,
  type ProductDto,
  type StockOverviewResponse,
  type WastageResponse,
} from '@vp/admin-contracts';
import { authFixtures, productsFixtures } from '@vp/admin-contracts/fixtures';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';

const overview: StockOverviewResponse = {
  kpis: {
    stockValueAtCostPaise: 72_000,
    trackedCount: 2,
    runningLow: { count: 1, names: ['Onion'] },
    wastageToday: { costPaise: 4_200, entries: 1 },
    mismatchCount: 1,
  },
  items: [
    {
      productId: 1,
      name: 'Tomato',
      nameHi: 'Tamatar',
      unit: 'kg',
      icon: 'tomato',
      onHandMilli: 18_500,
      mismatch: false,
    },
    {
      productId: 2,
      name: 'Onion',
      nameHi: 'Pyaz',
      unit: 'kg',
      icon: 'onion',
      onHandMilli: -2_000,
      mismatch: true,
    },
  ],
};
const managerOverview: StockOverviewResponse = {
  ...overview,
  kpis: {
    trackedCount: 2,
    runningLow: overview.kpis.runningLow,
    wastageToday: { entries: 1 },
    mismatchCount: 1,
  },
};

const wastageRow: WastageResponse['items'][number] = {
  id: 5,
  productId: 1,
  productName: 'Tomato',
  unit: 'kg',
  qtyMilli: 1_500,
  reason: 'spoiled',
  costPaise: 4_200,
  createdAt: '2026-12-04T10:12:00.000Z',
  createdBy: { id: 1, name: 'Owner' },
};

const mismatches: MismatchesResponse = {
  items: [
    { productId: 2, name: 'Onion', unit: 'kg', onHandMilli: -2_000, mismatchSince: '2026-12-03' },
  ],
};

const tomato: ProductDto = { ...productsFixtures.productForOwner, nameDev: '' };
const onion: ProductDto = { ...tomato, id: 2, name: 'Onion', nameHi: 'Pyaz', costPaise: 2_000 };

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

function stock(
  opts: {
    overview?: StockOverviewResponse;
    wastage?: WastageResponse['items'];
    mismatches?: MismatchesResponse;
    products?: ProductDto[];
  } = {},
) {
  server.use(
    http.get(`${API}/stock/overview`, () => HttpResponse.json(opts.overview ?? overview)),
    http.get(`${API}/stock/wastage`, () => {
      const items = opts.wastage ?? [wastageRow];
      return HttpResponse.json({
        items,
        nextCursor: null,
        summary: {
          // ‡ left out when the rows carry no cost (the Manager's view).
          ...(items.every((w) => w.costPaise !== undefined)
            ? { totalCostPaise: items.reduce((sum, w) => sum + (w.costPaise ?? 0), 0) }
            : {}),
          entries: items.length,
        },
      } satisfies WastageResponse);
    }),
    http.get(`${API}/stock/mismatches`, () => HttpResponse.json(opts.mismatches ?? mismatches)),
    http.get(`${API}/products`, () =>
      HttpResponse.json({
        items: opts.products ?? [tomato, onion],
        counts: { all: 2, outOfStock: 0, notTracked: 0 },
      }),
    ),
  );
}

const openStock = async (path = '/stock') => {
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Stock & wastage' });
  await screen.findByText('Stock value at cost');
  return view;
};
const kpi = (name: string) => screen.getByRole('group', { name });

describe('Stock & wastage — KPIs and Overview (03 C.8)', () => {
  it('shows the four KPI cards', async () => {
    me('owner');
    stock();
    await openStock();
    expect(await within(kpi('Stock value at cost')).findByText('₹720')).toBeInTheDocument();
    expect(kpi('Stock value at cost')).toHaveTextContent('2 tracked items');
    expect(kpi('Running low')).toHaveTextContent('1Onion');
    expect(kpi('Wastage today')).toHaveTextContent('₹42.00');
    expect(kpi('Wastage today')).toHaveTextContent('1 entries at cost price');
    expect(kpi('Count mismatches')).toHaveTextContent('Count & correct below');
    expect(screen.getByRole('tab', { name: 'Mismatches · 1' })).toBeInTheDocument();
  });

  it('lists tracked products with their level and opens Add stock', async () => {
    me('owner');
    stock();
    const bodies: { body: ReceiveStockRequest; key: string | null }[] = [];
    server.use(
      http.post(`${API}/stock/receipts`, async ({ request }) => {
        bodies.push({
          body: ReceiveStockRequest.parse(await request.json()),
          key: request.headers.get('idempotency-key'),
        });
        return HttpResponse.json(
          { movementId: 1, product: { id: 1, onHandMilli: 23_500, mismatch: false } },
          { status: 201 },
        );
      }),
    );
    const { router } = await openStock();
    const row = await screen.findByRole('row', { name: /Tomato \(Tamatar\)/ });
    expect(within(row).getByText('18.5 kg')).toBeInTheDocument();
    expect(within(row).getByTestId('level')).toHaveStyle({ width: '37%' });
    const onionRow = screen.getByRole('row', { name: /Onion \(Pyaz\)/ });
    expect(within(onionRow).getByText('-2 kg')).toBeInTheDocument();
    expect(within(onionRow).getByTestId('level')).toHaveClass(/low/);
    fireEvent.click(within(row).getByRole('button', { name: 'Add stock' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add stock · Tomato' });
    expect(router.state.location.search).toContain('add=1');
    expect(within(dialog).getByText('Now 18.5 kg')).toBeInTheDocument();
    const add = within(dialog).getByRole('button', { name: 'Add to stock' });
    expect(add).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: '+5 kg' }));
    expect(within(dialog).getByRole('textbox', { name: 'Quantity received (kg)' })).toHaveValue(
      '5',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: '+10 kg' }));
    expect(within(dialog).getByRole('textbox', { name: 'Quantity received (kg)' })).toHaveValue(
      '10',
    );
    fireEvent.click(add);
    expect(await screen.findByText('Tomato +10 kg added')).toBeInTheDocument();
    expect(bodies[0]?.body).toEqual({ productId: 1, qtyMilli: 10_000 });
    expect(bodies[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('reuses the Idempotency-Key when Add to stock is retried after a network error', async () => {
    me('owner');
    stock();
    const keys: (string | null)[] = [];
    let calls = 0;
    server.use(
      http.post(`${API}/stock/receipts`, ({ request }) => {
        keys.push(request.headers.get('idempotency-key'));
        calls += 1;
        if (calls === 1) return HttpResponse.error();
        return HttpResponse.json(
          { movementId: 1, product: { id: 1, onHandMilli: 23_500, mismatch: false } },
          { status: 201 },
        );
      }),
    );
    await openStock('/stock?add=1');
    const dialog = await screen.findByRole('dialog', { name: 'Add stock · Tomato' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Quantity received (kg)' }), {
      target: { value: '5' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to stock' }));
    expect(
      await screen.findByText('No connection. Check the internet and try again.'),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to stock' }));
    expect(await screen.findByText('Tomato +5 kg added')).toBeInTheDocument();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it('toasts the server message and closes when the product is no longer tracked', async () => {
    me('owner');
    stock();
    server.use(
      http.post(`${API}/stock/receipts`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'PRODUCT_NOT_TRACKED',
              message: 'Turn on stock tracking for this item first.',
              requestId: 'r',
            },
          },
          { status: 422 },
        ),
      ),
    );
    await openStock('/stock?add=1');
    const dialog = await screen.findByRole('dialog', { name: 'Add stock · Tomato' });
    fireEvent.click(within(dialog).getByRole('button', { name: '+5 kg' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to stock' }));
    expect(
      await screen.findByText('Turn on stock tracking for this item first.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('says how to start when nothing is tracked', async () => {
    me('owner');
    stock({ overview: { ...overview, items: [] } });
    await openStock();
    expect(
      await screen.findByText('No tracked products. Turn on stock tracking in Products.'),
    ).toBeInTheDocument();
  });
});

describe('Wastage tab', () => {
  it('records wastage with a cost preview, clears the quantity and toasts', async () => {
    me('owner');
    stock();
    const bodies: RecordWastageRequest[] = [];
    server.use(
      http.post(`${API}/stock/wastage`, async ({ request }) => {
        bodies.push(RecordWastageRequest.parse(await request.json()));
        return HttpResponse.json(
          { wastageId: 6, costPaise: 4_000, product: { id: 2, onHandMilli: -4_000 } },
          { status: 201 },
        );
      }),
    );
    await openStock('/stock?tab=wastage');
    const form = await screen.findByRole('form', { name: 'Record wastage' });
    const product = within(form).getByRole('combobox', { name: 'Product' });
    await waitFor(() => {
      expect(product).toHaveValue('1');
    });
    expect(within(form).getByText('Cost is worked out from the cost price')).toBeInTheDocument();
    const save = within(form).getByRole('button', { name: 'Save wastage' });
    expect(save).toBeDisabled();
    fireEvent.change(product, { target: { value: '2' } });
    const qty = within(form).getByRole('textbox', { name: 'Quantity (kg)' });
    expect(qty).toHaveAttribute('placeholder', 'e.g. 1.5');
    fireEvent.change(qty, { target: { value: '2' } });
    expect(within(form).getByText('≈ ₹40.00 at cost · stock goes down')).toBeInTheDocument();
    expect(within(form).getByRole('radio', { name: 'Spoiled' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.click(within(form).getByRole('radio', { name: 'Damaged' }));
    fireEvent.click(save);
    expect(await screen.findByText('Wastage saved · Onion')).toBeInTheDocument();
    expect(bodies).toEqual([{ productId: 2, qtyMilli: 2_000, reason: 'damaged' }]);
    expect(qty).toHaveValue('');
    expect(product).toHaveValue('2');
    expect(within(form).getByRole('radio', { name: 'Damaged' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it("shows today's log with total, reason, cost and time", async () => {
    me('owner');
    stock();
    await openStock('/stock?tab=wastage');
    const log = await screen.findByRole('region', { name: "Today's wastage" });
    expect(await within(log).findByText('₹42.00 at cost')).toBeInTheDocument();
    const row = within(log).getByRole('row', { name: /Tomato/ });
    expect(row).toHaveTextContent('1.5 kg');
    expect(row).toHaveTextContent('Spoiled');
    expect(row).toHaveTextContent('₹42.00');
    expect(row).toHaveTextContent('3:42 PM');
  });

  it('says when no wastage is recorded today', async () => {
    me('owner');
    stock({ wastage: [] });
    await openStock('/stock?tab=wastage');
    expect(await screen.findByText('No wastage recorded today.')).toBeInTheDocument();
  });
});

describe('Mismatches tab', () => {
  it('asks for a count, then corrects and toasts', async () => {
    me('owner');
    stock();
    const bodies: CountStockRequest[] = [];
    server.use(
      http.post(`${API}/stock/counts`, async ({ request }) => {
        bodies.push(CountStockRequest.parse(await request.json()));
        return HttpResponse.json(
          {
            countId: 1,
            previousMilli: -2_000,
            countedMilli: 4_000,
            deltaMilli: 6_000,
            product: { id: 2, onHandMilli: 4_000, mismatch: false },
          },
          { status: 201 },
        );
      }),
    );
    await openStock('/stock?tab=mismatches');
    const row = await screen.findByRole('group', { name: 'Onion' });
    expect(
      within(row).getByText(
        'Counter sold more than stock on 03-12-2026. Count the shelf and correct.',
      ),
    ).toBeInTheDocument();
    expect(within(row).getByText('-2 kg')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Count & correct' }));
    expect(await screen.findByText('Enter the counted quantity')).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
    const input = within(row).getByRole('textbox', { name: 'Counted now (kg)' });
    expect(input).toHaveAttribute('placeholder', 'Count on shelf');
    fireEvent.change(input, { target: { value: '-1' } });
    expect(input).toHaveValue('');
    fireEvent.change(input, { target: { value: '4' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Count & correct' }));
    expect(await screen.findByText('Onion corrected to 4 kg')).toBeInTheDocument();
    expect(bodies).toEqual([{ productId: 2, countedMilli: 4_000 }]);
  });

  it('shows "All counts match" when nothing is flagged', async () => {
    me('owner');
    stock({
      mismatches: { items: [] },
      overview: { ...overview, kpis: { ...overview.kpis, mismatchCount: 0 } },
    });
    await openStock('/stock?tab=mismatches');
    const panel = screen.getByRole('tabpanel');
    expect(await within(panel).findByText('All counts match')).toBeInTheDocument();
    expect(
      within(panel).getByText(
        'Mismatches appear when the counter sells more than the system shows.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Mismatches' })).toBeInTheDocument();
  });
});

describe('Stock & wastage — Manager', () => {
  it('masks the stock value and wastage costs it is not sent', async () => {
    me('manager');
    const managerProducts = [tomato, onion].map(
      ({ costPaise: _c, marginPct: _m, earnPerUnitPaise: _e, ...p }) => p,
    );
    stock({
      overview: managerOverview,
      wastage: [{ ...wastageRow, costPaise: undefined }],
      products: managerProducts,
    });
    await openStock();
    expect(kpi('Stock value at cost')).toHaveTextContent('₹ ••••');
    expect(kpi('Wastage today')).toHaveTextContent('₹ ••••');
    fireEvent.click(screen.getByRole('tab', { name: 'Wastage' }));
    const log = await screen.findByRole('region', { name: "Today's wastage" });
    expect(await within(log).findByText('₹ •••• at cost')).toBeInTheDocument();
    expect(
      within(within(log).getByRole('row', { name: /Tomato/ })).getByRole('img', { name: 'Hidden' }),
    ).toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Record wastage' });
    fireEvent.change(within(form).getByRole('textbox', { name: 'Quantity (kg)' }), {
      target: { value: '2' },
    });
    expect(within(form).getByText('Cost is worked out from the cost price')).toBeInTheDocument();
  });

  it('keeps the save button busy while a slow save is pending', async () => {
    me('manager');
    stock();
    server.use(
      http.post(`${API}/stock/wastage`, async () => {
        await delay(100);
        return HttpResponse.json(
          { wastageId: 6, product: { id: 1, onHandMilli: 17_000 } },
          { status: 201 },
        );
      }),
    );
    await openStock('/stock?tab=wastage');
    const form = await screen.findByRole('form', { name: 'Record wastage' });
    await waitFor(() => {
      expect(within(form).getByRole('combobox', { name: 'Product' })).toHaveValue('1');
    });
    fireEvent.change(within(form).getByRole('textbox', { name: 'Quantity (kg)' }), {
      target: { value: '1.5' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Save wastage' }));
    await waitFor(() => {
      expect(within(form).getByRole('button', { name: 'Save wastage' })).toHaveAttribute(
        'aria-busy',
        'true',
      );
    });
    expect(await screen.findByText('Wastage saved · Tomato')).toBeInTheDocument();
  });
});

describe('review fixes (milestone 5 review)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('follows the business date: after midnight the log asks for the new day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T18:29:00Z')); // 23:59 IST
    me('owner');
    stock();
    const dates: (string | null)[] = [];
    server.use(
      http.get(`${API}/stock/wastage`, ({ request }) => {
        dates.push(new URL(request.url).searchParams.get('date'));
        return HttpResponse.json({
          items: [],
          nextCursor: null,
          summary: { totalCostPaise: 0, entries: 0 },
        });
      }),
    );
    await openStock('/stock?tab=wastage');
    await waitFor(() => {
      expect(dates).toContain('2026-12-04');
    });
    vi.setSystemTime(new Date('2026-12-04T18:31:00Z')); // 00:01 IST next day
    fireEvent.focus(window);
    await waitFor(() => {
      expect(dates).toContain('2026-12-05');
    });
  });

  it('never drifts to another product when the picked one disappears', async () => {
    me('owner');
    const products = [tomato, onion];
    stock({ products });
    server.use(
      http.post(`${API}/stock/wastage`, () => {
        products.splice(1, 1);
        return HttpResponse.json(
          {
            error: {
              code: 'PRODUCT_ARCHIVED',
              message: 'This product was removed from the list.',
              requestId: 'r',
            },
          },
          { status: 409 },
        );
      }),
    );
    await openStock('/stock?tab=wastage');
    const form = await screen.findByRole('form', { name: 'Record wastage' });
    const product = within(form).getByRole('combobox', { name: 'Product' });
    await waitFor(() => {
      expect(product).toHaveValue('1');
    });
    fireEvent.change(product, { target: { value: '2' } });
    const qty = within(form).getByRole('textbox', { name: 'Quantity (kg)' });
    fireEvent.change(qty, { target: { value: '2' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save wastage' }));
    expect(await screen.findByText('This product was removed from the list.')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(form).queryByRole('option', { name: 'Onion (Pyaz)' })).toBeNull();
    });
    expect(qty).toHaveValue('');
    expect(within(form).getByRole('button', { name: 'Save wastage' })).toBeDisabled();
  });

  it('Add stock says why for any other refusal', async () => {
    me('owner');
    stock();
    server.use(
      http.post(`${API}/stock/receipts`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'IDEMPOTENCY_KEY_REUSED',
              message: 'This request is still being saved. Try again in a moment.',
              requestId: 'r',
            },
          },
          { status: 409 },
        ),
      ),
    );
    await openStock('/stock?add=1');
    const dialog = await screen.findByRole('dialog', { name: 'Add stock · Tomato' });
    fireEvent.click(within(dialog).getByRole('button', { name: '+5 kg' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to stock' }));
    expect(
      await screen.findByText('This request is still being saved. Try again in a moment.'),
    ).toBeInTheDocument();
  });

  it('stops paging the log after a failed page and offers a retry', async () => {
    class SeeAll {
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe(target: Element) {
        this.callback(
          [{ isIntersecting: true, target } as unknown as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        );
      }
      disconnect() {
        // Nothing to release in the stub.
      }
    }
    vi.stubGlobal('IntersectionObserver', SeeAll);
    me('owner');
    stock();
    let pageTwo = 0;
    server.use(
      http.get(`${API}/stock/wastage`, ({ request }) => {
        if (new URL(request.url).searchParams.get('cursor') !== null) {
          pageTwo += 1;
          return HttpResponse.json(
            { error: { code: 'VALIDATION_FAILED', message: 'Bad cursor.', requestId: 'r' } },
            { status: 400 },
          );
        }
        return HttpResponse.json({
          items: [wastageRow],
          nextCursor: '5',
          summary: { totalCostPaise: 4_200, entries: 2 },
        });
      }),
    );
    await openStock('/stock?tab=wastage');
    const log = await screen.findByRole('region', { name: "Today's wastage" });
    expect(await within(log).findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 300));
    expect(pageTwo).toBe(1);
  });
});
