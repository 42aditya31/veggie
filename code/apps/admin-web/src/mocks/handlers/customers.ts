import { customersFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';
const F = customersFixtures;

/** #26–#30 for `dev:mock` and tests (13 §9). */
export const customersHandlers = [
  http.get(`${API}/customers`, () => HttpResponse.json(F.list)),
  http.get(`${API}/customers/:id/ledger`, () => HttpResponse.json(F.ledger)),
  http.get(`${API}/customers/:id/bills`, () => HttpResponse.json(F.bills)),
  http.get(`${API}/customers/:id`, () => HttpResponse.json(F.detail)),
  http.post(`${API}/customers/:id/udhaar-receipts`, () =>
    HttpResponse.json(F.udhaarResponse, { status: 201 }),
  ),
];
