import { pricesFixtures, productsFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #9–#13 for `dev:mock` and tests (13 §9): the owner's view of the fixture rows. */
export const pricesHandlers = [
  http.get(`${API}/prices`, () => HttpResponse.json(pricesFixtures.listResponse)),
  http.get(`${API}/categories`, () => HttpResponse.json(productsFixtures.categoriesResponse)),
  http.post(`${API}/prices/daily-costs/preview`, () =>
    HttpResponse.json(pricesFixtures.previewResponse),
  ),
  http.post(`${API}/prices/daily-costs`, () => HttpResponse.json(pricesFixtures.saveResponse)),
  http.put(`${API}/products/:id/availability`, () =>
    HttpResponse.json(pricesFixtures.availabilityResponse),
  ),
];
