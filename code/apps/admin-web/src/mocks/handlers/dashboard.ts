import { dashboardFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';
const F = dashboardFixtures;

/** #4–#8 for `dev:mock` and tests (13 §9); tests switch to `summaryManager` for the Manager. */
export const dashboardHandlers = [
  http.get(`${API}/dashboard/attention`, () => HttpResponse.json(F.attentionResponse)),
  http.get(`${API}/dashboard/summary`, () => HttpResponse.json(F.summaryOwner)),
  http.get(`${API}/dashboard/top-products`, () => HttpResponse.json(F.topProducts)),
  http.get(`${API}/dashboard/sales-by-hour`, () => HttpResponse.json(F.salesByHour)),
  http.get(`${API}/dashboard/money-flow`, () => HttpResponse.json(F.moneyFlow)),
];
