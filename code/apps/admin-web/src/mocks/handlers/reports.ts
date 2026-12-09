import { reportsFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #39–#41 for `dev:mock` and tests (13 §9); tests switch to `wastageManager` for the Manager. */
export const reportsHandlers = [
  http.get(`${API}/reports/daily-sales`, () => HttpResponse.json(reportsFixtures.dailySales)),
  http.get(`${API}/reports/payment-modes`, () => HttpResponse.json(reportsFixtures.paymentModes)),
  http.get(`${API}/reports/wastage`, () => HttpResponse.json(reportsFixtures.wastageOwner)),
];
