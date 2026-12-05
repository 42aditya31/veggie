import { expensesFixtures, payrollFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #51–#67 for `dev:mock` and tests (13 §9). */
export const expensesHandlers = [
  http.get(`${API}/expense-categories`, () =>
    HttpResponse.json(expensesFixtures.categoriesResponse),
  ),
  http.get(`${API}/expenses/overview`, () => HttpResponse.json(expensesFixtures.overviewResponse)),
  http.get(`${API}/expense-budgets`, () => HttpResponse.json(expensesFixtures.budgetsResponse)),
  http.put(`${API}/expense-budgets`, () => HttpResponse.json(expensesFixtures.budgetsResponse)),
  http.get(`${API}/expenses`, () => HttpResponse.json(expensesFixtures.listResponse)),
  http.get(`${API}/expenses/:code`, () => HttpResponse.json(expensesFixtures.detailResponse)),
  http.post(`${API}/expenses`, () =>
    HttpResponse.json(expensesFixtures.createBillResponse, { status: 201 }),
  ),
  http.post(`${API}/expenses/:code/mark-paid`, () =>
    HttpResponse.json(expensesFixtures.markPaidResponse),
  ),
  http.post(`${API}/expense-photos`, () =>
    HttpResponse.json(expensesFixtures.photoUploadResponse, { status: 201 }),
  ),
  http.get(`${API}/advances/running`, () => HttpResponse.json(payrollFixtures.running)),
  http.get(`${API}/advances`, () => HttpResponse.json(payrollFixtures.advances)),
  http.put(`${API}/employees/:code/advance-emi`, () =>
    HttpResponse.json(payrollFixtures.setEmiResponse),
  ),
];
