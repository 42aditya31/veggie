import { employeesFixtures, payrollFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

const API = '*/api/admin/v1';

/** #42–#50, #53 for `dev:mock` and tests (13 §9): the owner's view of the fixture rows. */
export const employeesHandlers = [
  http.get(`${API}/employees`, () => HttpResponse.json(employeesFixtures.list)),
  http.get(`${API}/employees/:code`, () => HttpResponse.json(employeesFixtures.detail)),
  http.post(`${API}/employees`, () =>
    HttpResponse.json(employeesFixtures.addResponse, { status: 201 }),
  ),
  http.patch(`${API}/employees/:code`, () => HttpResponse.json(employeesFixtures.updateResponse)),
  http.post(`${API}/employees/:code/payments`, () =>
    HttpResponse.json(payrollFixtures.paySalaryResponse, { status: 201 }),
  ),
  http.get(`${API}/pay-periods`, () => HttpResponse.json(payrollFixtures.payPeriods)),
  http.post(`${API}/pay-periods`, () =>
    HttpResponse.json(payrollFixtures.payPeriod, { status: 201 }),
  ),
  http.post(`${API}/advances`, () =>
    HttpResponse.json(payrollFixtures.payAdvanceResponse, { status: 201 }),
  ),
  http.get(`${API}/advances/employee-options`, () =>
    HttpResponse.json(payrollFixtures.employeeOptions),
  ),
];
