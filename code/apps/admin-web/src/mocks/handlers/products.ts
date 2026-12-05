import { productsFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #14–#19 for `dev:mock` and tests (13 §9): the owner's view of the fixture product. */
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
];
