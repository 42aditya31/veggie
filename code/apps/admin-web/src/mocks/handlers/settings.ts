import { settingsFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #87–#89 for `dev:mock` and tests (13 §9). */
export const settingsHandlers = [
  http.get(`${API}/settings`, () => HttpResponse.json(settingsFixtures.settings)),
  http.patch(`${API}/settings`, () => HttpResponse.json(settingsFixtures.regularGst)),
  http.put(`${API}/settings/owner-approval-pin`, () => new HttpResponse(null, { status: 204 })),
];
