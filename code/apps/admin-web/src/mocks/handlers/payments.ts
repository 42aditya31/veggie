import { dayCloseFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #34–#38 for `dev:mock` and tests (13 §9). */
export const paymentsHandlers = [
  http.get(`${API}/payments/summary`, () => HttpResponse.json(dayCloseFixtures.paymentsSummary)),
  http.get(`${API}/payments/upi-receipts`, () => HttpResponse.json(dayCloseFixtures.upiReceipts)),
  http.get(`${API}/day-closes/:date`, () => HttpResponse.json(dayCloseFixtures.openDay)),
  http.post(`${API}/day-closes`, () =>
    HttpResponse.json(dayCloseFixtures.approveResponse, { status: 201 }),
  ),
  http.post(`${API}/day-closes/:date/reopen`, () =>
    HttpResponse.json(dayCloseFixtures.reopenResponse),
  ),
];
