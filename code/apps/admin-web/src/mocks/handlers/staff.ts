import { staffFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #82–#86 for `dev:mock` and tests (13 §9). */
export const staffHandlers = [
  http.get(`${API}/permissions/matrix`, () => HttpResponse.json(staffFixtures.permissionMatrix)),
  http.post(`${API}/admin-users`, () =>
    HttpResponse.json(staffFixtures.createManagerResponse, { status: 201 }),
  ),
  http.get(`${API}/staff/overview`, () => HttpResponse.json(staffFixtures.overview)),
  http.post(`${API}/admin-users/:id/pin-reset`, () =>
    HttpResponse.json(staffFixtures.resetManagerPinResponse),
  ),
  http.post(`${API}/admin-users/:id/deactivate`, () =>
    HttpResponse.json(staffFixtures.deactivateManagerResponse),
  ),
];
