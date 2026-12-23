import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  CreateProductRequest,
  UpdateMarginsRequest,
  UpdateProductRequest,
  type ProductDto,
} from '@vp/admin-contracts';
import { authFixtures, productsFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';

const tomato: ProductDto = { ...productsFixtures.productForOwner, nameDev: 'टमाटर', version: 7 };
const onion: ProductDto = {
  ...tomato,
  id: 2,
  name: 'Onion',
  nameHi: 'Pyaz',
  nameDev: '',
  costPaise: 2_000,
  pricePaise: 2_800,
  onHandMilli: 2_000,
  favourite: false,
};
const spinach: ProductDto = {
  ...tomato,
  id: 3,
  name: 'Spinach',
  nameHi: 'Palak',
  nameDev: '',
  categoryId: 2,
  unit: 'bunch',
  costPaise: 1_000,
  marginPct: 50,
  pricePaise: 1_500,
  trackStock: false,
  onHandMilli: null,
  available: false,
};
const ownerRows = [tomato, onion, spinach];
const forManager = ({
  costPaise: _c,
  marginPct: _m,
  earnPerUnitPaise: _e,
  ...row
}: ProductDto): ProductDto => row;
const managerRows = ownerRows.map(forManager);

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

function products(rows: ProductDto[]) {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/products`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      queries.push(params);
      const filter = params.get('filter') ?? 'all';
      const q = (params.get('q') ?? '').toLowerCase();
      const out = (p: ProductDto) => (p.trackStock ? (p.onHandMilli ?? 0) <= 0 : !p.available);
      const items = rows
        .filter((p) => filter !== 'out_of_stock' || out(p))
        .filter((p) => filter !== 'not_tracked' || !p.trackStock)
        .filter((p) => `${p.name} ${p.nameHi}`.toLowerCase().includes(q));
      return HttpResponse.json({
        items,
        counts: {
          all: rows.length,
          outOfStock: rows.filter(out).length,
          notTracked: rows.filter((p) => !p.trackStock).length,
        },
      });
    }),
    http.get(`${API}/products/:id`, ({ params }) => {
      const found = rows.find((p) => String(p.id) === params.id);
      return found
        ? HttpResponse.json(found)
        : HttpResponse.json(
            { error: { code: 'NOT_FOUND', message: 'Not found.', requestId: 'r' } },
            { status: 404 },
          );
    }),
    http.get(`${API}/categories`, () => HttpResponse.json(productsFixtures.categoriesResponse)),
  );
  return queries;
}

function patches(respond?: () => Response) {
  const calls: { body: UpdateProductRequest; ifMatch: string | null }[] = [];
  server.use(
    http.patch(`${API}/products/:id`, async ({ request }) => {
      const body = UpdateProductRequest.parse(await request.json());
      calls.push({ body, ifMatch: request.headers.get('if-match') });
      if (respond) return respond();
      return HttpResponse.json({ ...tomato, ...body, pricePaise: 4_200, version: 8 });
    }),
  );
  return calls;
}

const failure = (status: number, code: string, message: string, details?: object) =>
  HttpResponse.json(
    { error: { code, message, requestId: 'r', ...(details ? { details } : {}) } },
    { status },
  );

const openProducts = async (path = '/products') => {
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Products' });
  await within(screen.getByRole('table', { name: 'Products' })).findByRole('row', {
    name: /Tomato/,
  });
  return view;
};
const drawer = (name: string | RegExp) => screen.findByRole('dialog', { name });
const field = (scope: HTMLElement, name: string | RegExp) =>
  within(scope).getByRole('textbox', { name });
const type = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
};

describe('Products — Owner (03 C.7)', () => {
  it('lays each row out as the design does', async () => {
    me('owner');
    products(ownerRows);
    await openProducts();
    const row = screen.getByRole('row', { name: /Tomato/ });
    expect(within(row).getByText('टमाटर · Tamatar')).toBeInTheDocument();
    expect(within(row).getByText('Vegetables')).toBeInTheDocument();
    expect(within(row).getByText('kg')).toBeInTheDocument();
    expect(within(row).getByText('₹28.00')).toBeInTheDocument();
    expect(within(row).getByText('40%')).toBeInTheDocument();
    expect(within(row).getByText('₹39')).toBeInTheDocument();
    expect(within(row).getByText('18.5 kg')).toBeInTheDocument();
    expect(
      within(screen.getByRole('row', { name: /Onion/ })).queryByText(/· Pyaz/),
    ).not.toBeInTheDocument();
    const spinachRow = screen.getByRole('row', { name: /Spinach/ });
    expect(within(spinachRow).getByText('Out of stock')).toHaveClass(/danger/);
    expect(within(screen.getByRole('row', { name: /Onion/ })).getByText('2 kg')).toHaveClass(
      /amber/,
    );
    expect(screen.getByRole('radio', { name: 'All 3' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Out of stock 1' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Not tracked 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add product' })).toBeInTheDocument();
  });

  it('filters with the chips and searches on the server', async () => {
    me('owner');
    const queries = products(ownerRows);
    const { router } = await openProducts();
    fireEvent.click(screen.getByRole('radio', { name: 'Not tracked 1' }));
    await waitFor(() => {
      expect(screen.queryByRole('row', { name: /Tomato/ })).not.toBeInTheDocument();
    });
    expect(queries.at(-1)?.get('filter')).toBe('not_tracked');
    expect(router.state.location.search).toContain('filter=not_tracked');
    type(screen.getByRole('searchbox', { name: 'Search products, Hindi names' }), 'zzz');
    expect(await screen.findByText('No products match.')).toBeInTheDocument();
    expect(queries.at(-1)?.get('q')).toBe('zzz');
  });

  it('opens a row in the drawer with its values and the price it sells at', async () => {
    me('owner');
    products(ownerRows);
    const { router } = await openProducts();
    fireEvent.click(screen.getByRole('link', { name: 'Tomato' }));
    const d = await drawer('Edit product');
    expect(router.state.location.search).toContain('drawer=1');
    expect(
      await within(d).findByText('Vegetables · ID 1 · changes go live on the POS'),
    ).toBeInTheDocument();
    expect(field(d, 'Name')).toHaveValue('Tomato');
    expect(field(d, 'Local name (Hindi)')).toHaveValue('Tamatar');
    expect(field(d, "Today's cost / kg")).toHaveValue('28');
    expect(field(d, 'Margin')).toHaveValue('40');
    expect(within(d).getByTestId('selling-price')).toHaveTextContent('₹39');
    expect(within(d).getByText('You earn ₹11.00 per kg.')).toBeInTheDocument();
    expect(within(d).getByRole('img', { name: 'Main photo' })).toHaveAttribute(
      'src',
      expect.stringContaining(`/product-photos/${tomato.photos[0]?.fileId ?? ''}`),
    );
    expect(within(d).getByText('Photos save with the product.')).toBeInTheDocument();
    expect(within(d).getByRole('switch', { name: 'Show in POS favourites' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(field(d, 'In stock (kg)')).toHaveValue('18.5');
  });

  it('saves only the changed fields with If-Match and toasts the new price', async () => {
    me('owner');
    products(ownerRows);
    const calls = patches();
    const { router } = await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    fireEvent.click(within(d).getByRole('button', { name: '50%' }));
    expect(within(d).getByTestId('selling-price')).toHaveTextContent('₹42');
    fireEvent.click(within(d).getByRole('button', { name: 'Save product' }));
    expect(await screen.findByText('Saved · selling at ₹42')).toBeInTheDocument();
    expect(calls).toEqual([{ body: { marginPct: 50 }, ifMatch: '"7"' }]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(router.state.location.search).not.toContain('drawer');
  });

  it('shows the first failing rule only after a save attempt, and greys Save', async () => {
    me('owner');
    products(ownerRows);
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    type(field(d, 'Name'), '');
    expect(within(d).queryByText('Add a name.')).not.toBeInTheDocument();
    fireEvent.click(within(d).getByRole('button', { name: 'Save product' }));
    expect(within(d).getByText('Add a name.')).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Save product' })).toBeDisabled();
    type(field(d, 'Name'), 'Tomato');
    type(field(d, 'MRP (packed items, optional)'), '35');
    expect(within(d).getByText('Price goes above MRP ₹35. Lower the margin.')).toBeInTheDocument();
    expect(field(d, 'MRP (packed items, optional)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('on 412 shows the latest product and keeps the drawer open', async () => {
    me('owner');
    products(ownerRows);
    const latest = { ...tomato, name: 'Desi tomato', version: 9 };
    const calls = patches(() =>
      failure(412, 'PRECONDITION_FAILED', 'Updated elsewhere. Showing the latest.', {
        current: latest,
      }),
    );
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    type(field(d, 'Margin'), '45');
    fireEvent.click(within(d).getByRole('button', { name: 'Save product' }));
    expect(await screen.findByText('Updated elsewhere. Showing the latest.')).toBeInTheDocument();
    expect(field(d, 'Name')).toHaveValue('Desi tomato');
    expect(field(d, 'Margin')).toHaveValue('40');
    type(field(d, 'Margin'), '45');
    fireEvent.click(within(d).getByRole('button', { name: 'Save product' }));
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    expect(calls[1]?.ifMatch).toBe('"9"');
  });

  it('shows the server message for PRICE_ABOVE_MRP on the error line', async () => {
    me('owner');
    products(ownerRows);
    patches(() => failure(422, 'PRICE_ABOVE_MRP', 'Price goes above MRP ₹40. Lower the margin.'));
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    type(field(d, 'Margin'), '60');
    fireEvent.click(within(d).getByRole('button', { name: 'Save product' }));
    expect(
      await within(d).findByText('Price goes above MRP ₹40. Lower the margin.'),
    ).toBeInTheDocument();
  });

  it('adds a product with the defaults and toasts its price', async () => {
    me('owner');
    products(ownerRows);
    const bodies: CreateProductRequest[] = [];
    server.use(
      http.post(`${API}/products`, async ({ request }) => {
        const body = CreateProductRequest.parse(await request.json());
        bodies.push(body);
        return HttpResponse.json(
          { ...tomato, id: 9, name: body.name, pricePaise: 3_900 },
          { status: 201 },
        );
      }),
    );
    await openProducts();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    const d = await drawer('New product');
    expect(within(d).getByText('Fill the basics. Photos can come later.')).toBeInTheDocument();
    expect(field(d, 'Margin')).toHaveValue('40');
    expect(within(d).getByRole('radio', { name: 'Vegetables' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(d).getByTestId('selling-price')).toHaveTextContent('—');
    expect(within(d).getByText('Enter the cost and margin to see the price.')).toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: 'Delete product' })).not.toBeInTheDocument();
    type(field(d, 'Name'), 'Okra');
    type(field(d, "Today's cost / kg"), '28');
    fireEvent.click(within(d).getByRole('button', { name: 'Save product' }));
    expect(await screen.findByText('Okra added · selling at ₹39')).toBeInTheDocument();
    expect(bodies[0]).toMatchObject({
      name: 'Okra',
      categoryId: 1,
      unit: 'kg',
      costPaise: 2_800,
      marginPct: 40,
      trackStock: true,
      onHandMilli: 0,
    });
  });

  it('deletes (archives) after a confirm', async () => {
    me('owner');
    products(ownerRows);
    const archived: string[] = [];
    server.use(
      http.post(`${API}/products/:id/archive`, ({ params }) => {
        archived.push(String(params.id));
        return HttpResponse.json(productsFixtures.archiveResponse);
      }),
    );
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    fireEvent.click(within(d).getByRole('button', { name: 'Delete product' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Tomato?' });
    expect(
      within(confirm).getByText('It disappears from Admin and the POS. Past bills keep it.'),
    ).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete product' }));
    expect(await screen.findByText('Tomato removed')).toBeInTheDocument();
    expect(archived).toEqual(['1']);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('asks "Discard changes?" before closing a changed form; Esc there keeps the drawer', async () => {
    me('owner');
    products(ownerRows);
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    type(field(d, 'Name'), 'Tomatoes');
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    const confirm = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(
      within(confirm).getByText('Your changes to this product are not saved.'),
    ).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Edit product' })).toBeInTheDocument();
    fireEvent.click(within(d).getByRole('button', { name: 'Close' }));
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole('button', {
        name: 'Discard',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('closes an unchanged form without asking', async () => {
    me('owner');
    products(ownerRows);
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('says the product was removed for an unknown id', async () => {
    me('owner');
    products(ownerRows);
    await openProducts('/products?drawer=99');
    const d = await drawer('Edit product');
    expect(
      await within(d).findByText('This product was removed from the list.'),
    ).toBeInTheDocument();
    fireEvent.click(within(d).getAllByRole('button', { name: 'Close' })[0] ?? d);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});

describe('Update margins drawer (Owner)', () => {
  const marginInput = (d: HTMLElement, name: string) =>
    within(d).getByRole('textbox', { name: `Margin % for ${name}` });

  it('applies a bulk margin, counts the changes and saves them', async () => {
    me('owner');
    products(ownerRows);
    const bodies: UpdateMarginsRequest[] = [];
    server.use(
      http.post(`${API}/products/margin-updates`, async ({ request }) => {
        const body = UpdateMarginsRequest.parse(await request.json());
        bodies.push(body);
        return HttpResponse.json({ changed: body.items.length, items: [] });
      }),
    );
    await openProducts();
    fireEvent.click(screen.getByRole('button', { name: 'Update margins' }));
    const d = await drawer('Update margins');
    expect(
      within(d).getByText(
        "Set once. When you enter today's cost, the selling price follows this margin.",
      ),
    ).toBeInTheDocument();
    await within(d).findByText('earns ₹11.00 / kg');
    fireEvent.click(within(d).getByRole('radio', { name: 'Vegetables' }));
    expect(within(d).getByText('Same margin for vegetables')).toBeInTheDocument();
    fireEvent.click(within(d).getByRole('button', { name: 'Apply to 2 products' }));
    expect(await screen.findByText('Type a margin first')).toBeInTheDocument();
    type(within(d).getByRole('textbox', { name: 'Margin' }), '50');
    fireEvent.click(within(d).getByRole('button', { name: 'Apply to 2 products' }));
    expect(await screen.findByText('Applied to 2 products · review and save')).toBeInTheDocument();
    expect(marginInput(d, 'Tomato')).toHaveValue('50');
    expect(within(d).getByText('2 products changed · prices update on save')).toBeInTheDocument();
    fireEvent.click(within(d).getByRole('button', { name: 'Save margins' }));
    expect(
      await screen.findByText('Margins saved for 2 products · prices updated'),
    ).toBeInTheDocument();
    expect(bodies[0]?.items).toEqual([
      { productId: 1, marginPct: 50 },
      { productId: 2, marginPct: 50 },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('refuses to save while a margin is blank in a category not shown', async () => {
    me('owner');
    products(ownerRows);
    await openProducts('/products?drawer=margins');
    const d = await drawer('Update margins');
    await within(d).findByText('earns ₹11.00 / kg');
    type(marginInput(d, 'Tomato'), '');
    expect(within(d).getByText('fill the margin')).toBeInTheDocument();
    expect(within(d).getByText('1 product missing a margin')).toBeInTheDocument();
    fireEvent.click(within(d).getByRole('radio', { name: 'Leafy' }));
    expect(within(d).queryByRole('textbox', { name: 'Margin % for Tomato' })).toBeNull();
    fireEvent.click(within(d).getByRole('button', { name: 'Save margins' }));
    expect(await screen.findByText('Fill a margin for every product')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Update margins' })).toBeInTheDocument();
  });

  it('marks the row the server refuses for PRICE_ABOVE_MRP and stays open', async () => {
    me('owner');
    products(ownerRows);
    server.use(
      http.post(`${API}/products/margin-updates`, () =>
        failure(422, 'PRICE_ABOVE_MRP', 'Price goes above MRP ₹40. Lower the margin.', {
          productId: 1,
        }),
      ),
    );
    await openProducts('/products?drawer=margins');
    const d = await drawer('Update margins');
    await within(d).findByText('earns ₹11.00 / kg');
    type(marginInput(d, 'Tomato'), '60');
    fireEvent.click(within(d).getByRole('button', { name: 'Save margins' }));
    expect(
      await within(d).findByText('Price goes above MRP ₹40. Lower the margin.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Update margins' })).toBeInTheDocument();
  });
});

describe('Products — Manager (cost and margin hidden)', () => {
  it('locks cost and margin and hides "Add product"', async () => {
    me('manager');
    products(managerRows);
    await openProducts();
    const row = screen.getByRole('row', { name: /Tomato/ });
    expect(within(row).getAllByRole('img', { name: 'Hidden' })).toHaveLength(2);
    expect(within(row).getByText('₹39')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add product' })).not.toBeInTheDocument();
  });

  it('edits details without ever sending cost or margin; MRP_BELOW_PRICE marks the MRP', async () => {
    me('manager');
    products(managerRows);
    const calls = patches(() =>
      failure(422, 'MRP_BELOW_PRICE', "MRP can't be below the selling price ₹39."),
    );
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    expect(within(d).getByText('Only the owner can change cost and margin.')).toBeInTheDocument();
    expect(
      within(d).getByText('Prices follow the owner’s margin on each day’s cost.'),
    ).toBeInTheDocument();
    expect(within(d).queryByRole('textbox', { name: 'Margin' })).not.toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: 'Delete product' })).not.toBeInTheDocument();
    type(field(d, 'MRP (packed items, optional)'), '30');
    fireEvent.click(within(d).getByRole('button', { name: 'Save product' }));
    expect(
      await within(d).findByText("MRP can't be below the selling price ₹39."),
    ).toBeInTheDocument();
    expect(field(d, 'MRP (packed items, optional)')).toHaveAttribute('aria-invalid', 'true');
    expect(calls[0]?.body).toEqual({ mrpPaise: 3_000 });
  });

  it('turns ?drawer=margins into the owner-only toast and drops the param', async () => {
    me('manager');
    products(managerRows);
    const { router } = await openProducts('/products?drawer=margins');
    expect(await screen.findByText('Only the owner can change margins')).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.search).not.toContain('drawer');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('review fixes (milestone 4 review)', () => {
  it('saves a product whose stock went below zero without touching the stock', async () => {
    me('owner');
    products([{ ...tomato, onHandMilli: -500 }, onion, spinach]);
    const calls = patches();
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    type(field(d, 'Name'), 'Desi tomato');
    fireEvent.click(within(d).getByRole('button', { name: 'Save product' }));
    expect(await screen.findByText('Saved · selling at ₹42')).toBeInTheDocument();
    expect(calls[0]?.body).toEqual({ name: 'Desi tomato' });
  });

  it('opens a product from fresh data, not an older cached copy', async () => {
    me('owner');
    const rows = [...ownerRows];
    products(rows);
    const calls = patches();
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    rows[0] = { ...tomato, marginPct: 45, pricePaise: 4_100, version: 8 };
    fireEvent.click(screen.getByRole('link', { name: 'Tomato' }));
    const again = await drawer('Edit product');
    await waitFor(() => {
      expect(field(again, 'Margin')).toHaveValue('45');
    });
    type(field(again, 'Name'), 'Desi tomato');
    fireEvent.click(within(again).getByRole('button', { name: 'Save product' }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.ifMatch).toBe('"8"');
  });

  it('shows a deleted product as removed when its link is opened again', async () => {
    me('owner');
    const rows = [...ownerRows];
    products(rows);
    server.use(
      http.post(`${API}/products/:id/archive`, () => {
        rows.splice(0, 1);
        return HttpResponse.json(productsFixtures.archiveResponse);
      }),
    );
    const { router } = await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    fireEvent.click(within(d).getByRole('button', { name: 'Delete product' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Tomato?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete product' }));
    expect(await screen.findByText('Tomato removed')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await router.navigate('/products?drawer=1');
    const again = await drawer('Edit product');
    expect(
      await within(again).findByText('This product was removed from the list.'),
    ).toBeInTheDocument();
    expect(within(again).queryByRole('textbox', { name: /^Name$/ })).toBeNull();
  });

  it('offers a retry, not "removed", when the product cannot be loaded', async () => {
    me('owner');
    products(ownerRows);
    server.use(
      http.get(`${API}/products/:id`, () =>
        failure(500, 'INTERNAL', 'Something went wrong. Try again.'),
      ),
    );
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    expect(
      await within(d).findByText("Couldn't load this.", {}, { timeout: 6000 }),
    ).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(within(d).queryByText('This product was removed from the list.')).toBeNull();
  }, 10_000);

  it('brings a refused margin row into view and says why', async () => {
    me('owner');
    products(ownerRows);
    server.use(
      http.post(`${API}/products/margin-updates`, () =>
        failure(422, 'PRICE_ABOVE_MRP', 'Price goes above MRP ₹40. Lower the margin.', {
          productId: 1,
        }),
      ),
    );
    await openProducts('/products?drawer=margins');
    const d = await drawer('Update margins');
    await within(d).findByText('earns ₹11.00 / kg');
    type(within(d).getByRole('textbox', { name: 'Margin % for Tomato' }), '60');
    fireEvent.click(within(d).getByRole('radio', { name: 'Leafy' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Save margins' }));
    const input = await within(d).findByRole('textbox', { name: 'Margin % for Tomato' });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });
    expect(within(d).getByRole('radio', { name: 'All products' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getAllByText('Price goes above MRP ₹40. Lower the margin.')).toHaveLength(2);
  });

  it('does not show earnings while the margin is blank', async () => {
    me('owner');
    products(ownerRows);
    await openProducts('/products?drawer=1');
    const d = await drawer('Edit product');
    await within(d).findByDisplayValue('Tomato');
    type(field(d, 'Margin'), '');
    type(field(d, "Today's cost / kg"), '30');
    expect(within(d).getByText('Enter the cost and margin to see the price.')).toBeInTheDocument();
  });
});
