import { billsFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #31–#33 for `dev:mock` and tests (13 §9). */
export const billsHandlers = [
  http.get(`${API}/bills`, ({ request }) =>
    HttpResponse.json(
      new URL(request.url).searchParams.get('include') === 'edits'
        ? billsFixtures.listWithEdits
        : billsFixtures.list,
    ),
  ),
  http.get(`${API}/bills/:billNo`, () => HttpResponse.json(billsFixtures.detail)),
  http.post(`${API}/bills/:billNo/reprints`, ({ params }) =>
    HttpResponse.json({ billNo: String(params.billNo), reprintCount: 1 }, { status: 201 }),
  ),
];
