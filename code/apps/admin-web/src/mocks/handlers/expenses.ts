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
  http.get(`${API}/advances/running`, () => HttpResponse.json(payrollFixtures.running)),
  http.get(`${API}/advances`, () => HttpResponse.json(payrollFixtures.advances)),
  http.put(`${API}/employees/:code/advance-emi`, () =>
    HttpResponse.json(payrollFixtures.setEmiResponse),
  ),
];
