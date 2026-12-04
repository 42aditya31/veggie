import { staffFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #83–#86 for `dev:mock` and tests (13 §9). */
export const staffHandlers = [
  http.get(`${API}/permissions/matrix`, () => HttpResponse.json(staffFixtures.permissionMatrix)),
  http.post(`${API}/admin-users`, () =>
    HttpResponse.json(staffFixtures.createManagerResponse, { status: 201 }),
  ),
];
