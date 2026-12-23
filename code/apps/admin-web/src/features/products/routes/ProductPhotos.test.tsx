import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { CreateProductRequest, UpdateProductRequest, type ProductDto } from '@vp/admin-contracts';
import { authFixtures, productsFixtures } from '@vp/admin-contracts/fixtures';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';
import type * as PhotoImage from '../model/photo-image';

// jsdom cannot decode or draw images: the picked photo "loads" at the size its name says
// ("small.jpg" is 480 × 360, anything else 1600 × 1200) and "renders" to two tiny JPEG blobs.
vi.mock('../model/photo-image', async (original) => ({
  ...(await original<typeof PhotoImage>()),
  loadPhoto: (file: File) => {
    const [width, height] = file.name === 'small.jpg' ? [480, 360] : [1600, 1200];
    return Promise.resolve({ source: { close: () => undefined }, width, height });
  },
  renderPhoto: () =>
    Promise.resolve({
      photo: new Blob(['photo'], { type: 'image/jpeg' }),
      thumb: new Blob(['thumb'], { type: 'image/jpeg' }),
    }),
}));

const API = '*/api/admin/v1';
const uploaded = productsFixtures.photoUploadResponse;
const second = {
  fileId: '4b1c0e2f-3a4d-4e5f-8a6b-7c8d9e0f1a2b',
  thumbFileId: '5c2d1f30-4b5e-4f60-9b7c-8d9e0f1a2b3c',
};
const tomato: ProductDto = { ...productsFixtures.productForOwner, version: 7 };
const onion: ProductDto = {
  ...tomato,
  id: 2,
  name: 'Onion',
  nameHi: 'Pyaz',
  nameDev: '',
  photos: [],
};
const forManager = ({
  costPaise: _c,
  marginPct: _m,
  earnPerUnitPaise: _e,
  ...row
}: ProductDto): ProductDto => row;

const jpeg = (name = 'tomato.jpg') => new File(['x'], name, { type: 'image/jpeg' });

beforeEach(() => {
  // No canvas in jsdom: the stage draws nothing, quietly.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  vi.restoreAllMocks();
});

function me(who: 'owner' | 'manager') {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
}

function products(rows: ProductDto[]) {
  server.use(
    http.get(`${API}/products`, () =>
      HttpResponse.json({
        items: rows,
        counts: { all: rows.length, outOfStock: 0, notTracked: 0 },
      }),
    ),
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
}

/** Records each upload's form fields; `respond` replaces the 201. */
function uploads(respond?: () => Response | Promise<Response>) {
  const forms: string[][] = [];
  server.use(
    http.post(`${API}/product-photos`, async ({ request }) => {
      // jsdom's multipart body does not parse with Node's formData(): read the field names.
      const body = await request.text();
      forms.push([...body.matchAll(/form-data; name="(\w+)"/g)].map((m) => m[1] ?? ''));
      if (respond) return respond();
      return HttpResponse.json(uploaded, { status: 201 });
    }),
  );
  return forms;
}

function patches() {
  const bodies: UpdateProductRequest[] = [];
  server.use(
    http.patch(`${API}/products/:id`, async ({ request, params }) => {
      const body = UpdateProductRequest.parse(await request.json());
      bodies.push(body);
      const row = params.id === '2' ? onion : tomato;
      return HttpResponse.json({ ...row, ...body, version: 8 });
    }),
  );
  return bodies;
}

async function openDrawer(rows: ProductDto[], name: string) {
  products(rows);
  renderApp('/products');
  await screen.findByRole('heading', { level: 1, name: 'Products' });
  const table = screen.getByRole('table', { name: 'Products' });
  fireEvent.click(await within(table).findByRole('link', { name }));
  const drawer = await screen.findByRole('dialog', { name: 'Edit product' });
  await within(drawer).findByRole('heading', { name: 'Photos' });
  return drawer;
}

const card = (drawer: HTMLElement) => within(drawer).getByRole('region', { name: 'Photos' });
const popup = () => screen.findByRole('dialog', { name: 'Add photo' });
const pick = (file: File) => {
  fireEvent.change(screen.getByTestId('photo-file'), { target: { files: [file] } });
};

describe('Product photos in the drawer (spec 16 §4)', () => {
  it('adds a main photo: choose, make it square, use it, then Save sends it', async () => {
    me('owner');
    const forms = uploads();
    const sent = patches();
    const drawer = await openDrawer([tomato, onion], 'Onion');
    expect(within(card(drawer)).getByText('Up to 3 photos. The first one shows in lists.'));

    fireEvent.click(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    );
    const dialog = await popup();
    expect(within(dialog).getByText('Onion · main photo')).toBeInTheDocument();
    expect(within(dialog).getByText('Drop a photo here')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Use photo' })).toBeDisabled();

    pick(jpeg());
    expect(await within(dialog).findByTestId('photo-stage')).toBeInTheDocument();
    expect(within(dialog).getByRole('slider', { name: 'Zoom' })).toHaveValue('208');
    expect(within(dialog).queryByText(/This photo is small/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add photo' })).not.toBeInTheDocument();
    });
    expect(forms).toEqual([['photo', 'thumb']]);
    const main = within(card(drawer)).getByRole('img', { name: 'Main photo' });
    expect(main).toHaveAttribute('src', expect.stringContaining(uploaded.fileId));
    expect(within(card(drawer)).getByText('New')).toBeInTheDocument();
    expect(within(card(drawer)).getByText('Photos save with the product.')).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Save product' }));
    await waitFor(() => {
      expect(sent).toEqual([{ photos: [uploaded] }]);
    });
  });

  it('zooms, turns and moves the photo with the controls and the keyboard', async () => {
    me('owner');
    const drawer = await openDrawer([tomato, onion], 'Onion');
    fireEvent.click(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    );
    const dialog = await popup();
    pick(jpeg());
    const stage = await within(dialog).findByTestId('photo-stage');
    const canvas = within(dialog).getByTestId('photo-canvas');
    const zoom = within(dialog).getByRole('slider', { name: 'Zoom' });
    const before = Number(zoom.getAttribute('value'));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Zoom in' }));
    expect(Number(zoom.getAttribute('value'))).toBeGreaterThan(before);
    fireEvent.change(zoom, { target: { value: '0' } });
    expect(zoom).toHaveValue('0');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rotate' }));
    expect(canvas.style.transform).toContain('rotate(90deg)');

    fireEvent.change(zoom, { target: { value: '1000' } });
    fireEvent.keyDown(stage, { key: 'ArrowRight' });
    // jsdom writes "translate(8px)" for "translate(8px, 0px)".
    expect(canvas.style.transform).toMatch(/translate\(8px(, 0px)?\)/);
    fireEvent.keyDown(stage, { key: 'ArrowDown', shiftKey: true });
    expect(canvas.style.transform).toMatch(/translate\(8px, 40px\)/);
    fireEvent.keyDown(stage, { key: '-' });
    expect(Number(zoom.getAttribute('value'))).toBeLessThan(1000);
  });

  it('warns about a small photo and refuses a file that is not a photo', async () => {
    me('owner');
    const drawer = await openDrawer([tomato, onion], 'Onion');
    fireEvent.click(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    );
    const dialog = await popup();

    pick(new File(['%PDF'], 'bill.pdf', { type: 'application/pdf' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Pick a photo (JPG or PNG)');
    expect(within(dialog).getByRole('button', { name: 'Use photo' })).toBeDisabled();

    pick(jpeg('small.jpg'));
    expect(
      await within(dialog).findByText(
        'This photo is small (360 px). It may look soft on big screens.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the crop when the upload fails and offers "Try again"', async () => {
    me('owner');
    let fail = true;
    const forms = uploads(() =>
      fail
        ? HttpResponse.json(
            { error: { code: 'INTERNAL', message: 'Something went wrong.', requestId: 'r' } },
            { status: 500 },
          )
        : HttpResponse.json(uploaded, { status: 201 }),
    );
    const drawer = await openDrawer([tomato, onion], 'Onion');
    fireEvent.click(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    );
    const dialog = await popup();
    pick(jpeg());
    await within(dialog).findByTestId('photo-stage');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Couldn't upload the photo. Check the internet and try again.",
    );
    expect(within(dialog).getByTestId('photo-stage')).toBeInTheDocument();
    fail = false;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add photo' })).not.toBeInTheDocument();
    });
    expect(forms).toHaveLength(2);
    expect(within(card(drawer)).getByRole('img', { name: 'Main photo' })).toBeInTheDocument();
  });

  it('shows the server message for a refused file', async () => {
    me('owner');
    uploads(() =>
      HttpResponse.json(
        {
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Pick a photo (JPG or PNG)',
            requestId: 'r',
            details: { fieldErrors: { photo: 'Pick a photo (JPG or PNG)' } },
          },
        },
        { status: 400 },
      ),
    );
    const drawer = await openDrawer([tomato, onion], 'Onion');
    fireEvent.click(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    );
    const dialog = await popup();
    pick(jpeg());
    await within(dialog).findByTestId('photo-stage');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Pick a photo (JPG or PNG)');
  });

  it('shows the progress while uploading, and Cancel stops it without adding a photo', async () => {
    me('owner');
    uploads(async () => {
      await delay('infinite');
      return HttpResponse.json(uploaded, { status: 201 });
    });
    const drawer = await openDrawer([tomato, onion], 'Onion');
    fireEvent.click(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    );
    const dialog = await popup();
    pick(jpeg());
    await within(dialog).findByTestId('photo-stage');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));

    expect(await within(dialog).findByRole('status')).toHaveTextContent(/Uploading… \d+%/);
    expect(within(dialog).getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add photo' })).not.toBeInTheDocument();
    });
    expect(within(card(drawer)).queryByRole('img')).not.toBeInTheDocument();
  });

  it('opens with a file dropped on an empty slot, as photo 2', async () => {
    me('owner');
    uploads();
    const sent = patches();
    const drawer = await openDrawer([tomato, onion], 'Tomato');
    const slot = within(card(drawer)).getByRole('button', { name: 'Add photo 2' });
    fireEvent.drop(slot, { dataTransfer: { files: [jpeg()] } });

    const dialog = await popup();
    expect(within(dialog).getByText('Tomato · photo 2')).toBeInTheDocument();
    await within(dialog).findByTestId('photo-stage');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));
    expect(await within(card(drawer)).findByRole('img', { name: 'Photo 2' })).toHaveAttribute(
      'src',
      expect.stringContaining(uploaded.thumbFileId),
    );

    fireEvent.click(within(drawer).getByRole('button', { name: 'Save product' }));
    await waitFor(() => {
      expect(sent).toEqual([{ photos: [...tomato.photos, uploaded] }]);
    });
  });

  it('makes photo 2 the main one, removes and replaces, and saves the new order', async () => {
    me('owner');
    uploads();
    const sent = patches();
    const [first] = tomato.photos;
    if (first === undefined) throw new Error('the fixture tomato has a photo');
    const twoPhotos: ProductDto = { ...tomato, photos: [first, second] };
    const drawer = await openDrawer([twoPhotos, onion], 'Tomato');
    const photos = card(drawer);
    expect(within(photos).queryByText('New')).not.toBeInTheDocument();

    fireEvent.click(within(photos).getByRole('button', { name: 'Make main' }));
    expect(within(photos).getByRole('img', { name: 'Main photo' })).toHaveAttribute(
      'src',
      expect.stringContaining(second.fileId),
    );
    fireEvent.click(within(photos).getByRole('button', { name: 'Remove photo 2' }));
    expect(within(photos).queryByRole('img', { name: 'Photo 2' })).not.toBeInTheDocument();

    fireEvent.click(within(photos).getByRole('button', { name: 'Replace' }));
    const dialog = await popup();
    expect(within(dialog).getByText('Tomato · main photo')).toBeInTheDocument();
    pick(jpeg());
    await within(dialog).findByTestId('photo-stage');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));
    await waitFor(() => {
      expect(within(photos).getByRole('img', { name: 'Main photo' })).toHaveAttribute(
        'src',
        expect.stringContaining(uploaded.fileId),
      );
    });

    fireEvent.click(within(drawer).getByRole('button', { name: 'Save product' }));
    await waitFor(() => {
      expect(sent).toEqual([{ photos: [uploaded] }]);
    });
  });

  it('removes the only photo and saves an empty list', async () => {
    me('owner');
    const sent = patches();
    const drawer = await openDrawer([tomato, onion], 'Tomato');
    fireEvent.click(within(card(drawer)).getByRole('button', { name: 'Remove' }));
    expect(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    ).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save product' }));
    await waitFor(() => {
      expect(sent).toEqual([{ photos: [] }]);
    });
  });

  it('asks "Discard changes?" when only the photos changed', async () => {
    me('owner');
    const drawer = await openDrawer([tomato, onion], 'Tomato');
    fireEvent.click(within(card(drawer)).getByRole('button', { name: 'Remove' }));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeInTheDocument();
  });

  it('lets the Manager change photos without sending cost or margin', async () => {
    me('manager');
    uploads();
    const sent = patches();
    const drawer = await openDrawer([tomato, onion].map(forManager), 'Onion');
    fireEvent.click(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    );
    const dialog = await popup();
    pick(jpeg());
    await within(dialog).findByTestId('photo-stage');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));
    await within(card(drawer)).findByRole('img', { name: 'Main photo' });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save product' }));
    await waitFor(() => {
      expect(sent).toEqual([{ photos: [uploaded] }]);
    });
  });

  it('adds photos to a new product', async () => {
    me('owner');
    uploads();
    const created: CreateProductRequest[] = [];
    server.use(
      http.post(`${API}/products`, async ({ request }) => {
        created.push(CreateProductRequest.parse(await request.json()));
        return HttpResponse.json({ ...onion, id: 9, name: 'Okra' }, { status: 201 });
      }),
    );
    products([tomato, onion]);
    renderApp('/products');
    fireEvent.click(await screen.findByRole('button', { name: 'Add product' }));
    const drawer = await screen.findByRole('dialog', { name: 'New product' });
    const name = within(drawer).getByRole('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: 'Okra' } });
    fireEvent.change(within(drawer).getByRole('textbox', { name: /Today's cost/ }), {
      target: { value: '30' },
    });
    fireEvent.click(
      within(card(drawer)).getByRole('button', { name: /^Add photo\s*drop or click/ }),
    );
    const dialog = await popup();
    expect(within(dialog).getByText('Okra · main photo')).toBeInTheDocument();
    pick(jpeg());
    await within(dialog).findByTestId('photo-stage');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));
    await within(card(drawer)).findByRole('img', { name: 'Main photo' });

    await act(async () => {
      fireEvent.click(within(drawer).getByRole('button', { name: 'Save product' }));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(created[0]?.photos).toEqual([uploaded]);
    });
  });
});

describe('Products table thumbnail (spec 16 §4.5)', () => {
  it('shows the main photo instead of the icon when there is one', async () => {
    me('owner');
    products([tomato, onion]);
    renderApp('/products');
    const table = await screen.findByRole('table', { name: 'Products' });
    const tomatoRow = await within(table).findByRole('row', { name: /Tomato/ });
    const onionRow = within(table).getByRole('row', { name: /Onion/ });
    const thumb = tomatoRow.querySelector('img');
    expect(thumb?.getAttribute('src')).toContain(tomato.photos[0]?.thumbFileId);
    expect(onionRow.querySelector('img')).toBeNull();
  });
});
