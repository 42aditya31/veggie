import { posAdminFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';
const F = posAdminFixtures;
/** The counter asked for, as the server would answer it. */
const row = (code: unknown) => F.terminals.items.find((t) => t.code === code) ?? F.terminal;

/** #68–#81 for `dev:mock` and tests (13 §9). Tests override per case with `server.use`. */
export const terminalsHandlers = [
  http.get(`${API}/terminals`, () => HttpResponse.json(F.terminals)),
  http.post(`${API}/terminals`, () => HttpResponse.json(F.terminal, { status: 201 })),
  http.patch(`${API}/terminals/:code`, ({ params }) => HttpResponse.json(row(params.code))),
  http.put(`${API}/terminals/:code/assigned-cashier`, ({ params }) =>
    HttpResponse.json(row(params.code)),
  ),
  http.post(`${API}/terminals/:code/pairing-codes`, () =>
    HttpResponse.json(F.pairingCodeResponse, { status: 201 }),
  ),
  http.post(`${API}/terminals/:code/:action`, ({ params }) => HttpResponse.json(row(params.code))),
  http.get(`${API}/cashiers`, () => HttpResponse.json(F.cashiers)),
  http.post(`${API}/cashiers`, () => HttpResponse.json(F.createCashierResponse, { status: 201 })),
  http.post(`${API}/cashiers/:code/enable`, () => HttpResponse.json(F.enableCashierResponse)),
  http.post(`${API}/cashiers/:code/disable`, () =>
    HttpResponse.json({ ...F.createCashierResponse.cashier, active: false }),
  ),
  http.post(`${API}/cashiers/:code/pin-reset`, () => HttpResponse.json(F.pinResetResponse)),
];
