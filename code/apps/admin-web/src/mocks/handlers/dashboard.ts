import { dashboardFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #5 for `dev:mock` and tests (13 §9). */
export const dashboardHandlers = [
  http.get(`${API}/dashboard/attention`, () =>
    HttpResponse.json(dashboardFixtures.attentionResponse),
  ),
];
