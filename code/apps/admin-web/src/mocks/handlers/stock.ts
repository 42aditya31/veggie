import { stockFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #20–#25 for `dev:mock` and tests (13 §9): the owner's view of the fixture rows. */
export const stockHandlers = [
  http.get(`${API}/stock/overview`, () => HttpResponse.json(stockFixtures.overviewResponse)),
  http.post(`${API}/stock/receipts`, () =>
    HttpResponse.json(stockFixtures.receiveResponse, { status: 201 }),
  ),
  http.get(`${API}/stock/wastage`, () => HttpResponse.json(stockFixtures.wastageListResponse)),
  http.post(`${API}/stock/wastage`, () =>
    HttpResponse.json(stockFixtures.wastageResponse, { status: 201 }),
  ),
  http.get(`${API}/stock/mismatches`, () => HttpResponse.json(stockFixtures.mismatchesResponse)),
  http.post(`${API}/stock/counts`, () =>
    HttpResponse.json(stockFixtures.countResponse, { status: 201 }),
  ),
];
