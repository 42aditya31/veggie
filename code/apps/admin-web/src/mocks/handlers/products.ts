import { productsFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** A 1×1 off-white PNG: what `dev:mock` shows for every product photo. */
const PHOTO_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4/v37fwAJ+gPx7l+F7QAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

/** #14–#19, #98–#99 for `dev:mock` and tests (13 §9): the owner's view of the fixture product. */
export const productsHandlers = [
  http.get(`${API}/products`, () => HttpResponse.json(productsFixtures.listResponse)),
  http.get(`${API}/products/:id`, () => HttpResponse.json(productsFixtures.productForOwner)),
  http.post(`${API}/products`, () =>
    HttpResponse.json(productsFixtures.productForOwner, { status: 201 }),
  ),
  http.patch(`${API}/products/:id`, () => HttpResponse.json(productsFixtures.productForOwner)),
  http.post(`${API}/products/:id/archive`, () =>
    HttpResponse.json(productsFixtures.archiveResponse),
  ),
  http.post(`${API}/products/margin-updates`, () =>
    HttpResponse.json(productsFixtures.marginsResponse),
  ),
  http.post(`${API}/product-photos`, () =>
    HttpResponse.json(productsFixtures.photoUploadResponse, { status: 201 }),
  ),
  http.get(
    `${API}/product-photos/:fileId`,
    () => new HttpResponse(PHOTO_PNG, { headers: { 'content-type': 'image/png' } }),
  ),
];
