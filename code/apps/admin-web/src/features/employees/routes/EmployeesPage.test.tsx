import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  AddEmployeeRequest,
  OpenPayPeriodRequest,
  PayAdvanceRequest,
  PayEmployeeRequest,
  UpdateEmployeeRequest,
  type EmployeeDetail,
  type EmployeesResponse,
} from '@vp/admin-contracts';
import { authFixtures, employeesFixtures, payrollFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';
const list: EmployeesResponse = employeesFixtures.list;
const detail: EmployeeDetail = employeesFixtures.detail;

const managerList: EmployeesResponse = {
  items: [employeesFixtures.rowForManager],
  summary: {
    ...list.summary,
    monthlyPayrollPaise: undefined,
    stillToPayPaise: undefined,
  },
};
const {
  monthlySalaryPaise: _s,
  details: { salaryAccountMasked: _a, ...managerDetails },
  stats: { salaryPaymentsCount },
  salaryCard,
  payments,
  ...managerBase
} = detail;
const managerDetail: EmployeeDetail = {
  ...managerBase,
  pay: { status: 'partial', lastSalaryPaidOn: '2026-11-05' },
  details: managerDetails,
  stats: { salaryPaymentsCount },
  salaryCard:
    salaryCard === null
      ? null
      : {
          payMonth: salaryCard.payMonth,
          dueOn: salaryCard.dueOn,
          recoveryBooked: false,
          status: 'partial',
        },
  payments: payments.map(({ amountPaise: _x, ...p }) => ({
    ...p,
    note: 'Part payment · ₹ •••• balance',
  })),
};

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

function employees(opts: { list?: EmployeesResponse; detail?: EmployeeDetail } = {}) {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/employees`, ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return HttpResponse.json(opts.list ?? list);
    }),
    http.get(`${API}/employees/:code`, () => HttpResponse.json(opts.detail ?? detail)),
    http.get(`${API}/pay-periods`, () =>
      HttpResponse.json({
        items: [{ month: '2026-11-01', dueOn: '2026-12-05', closedAt: null, isCurrent: true }],
      }),
    ),
    http.get(`${API}/advances/employee-options`, () =>
      HttpResponse.json(payrollFixtures.employeeOptions),
    ),
  );
  return queries;
}

const failure = (status: number, code: string, message: string) =>
  HttpResponse.json({ error: { code, message, requestId: 'r' } }, { status });

const openEmployees = async (path = '/employees') => {
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Employees & salary' });
  await screen.findByRole('row', { name: /Pooja Patil/ });
  return view;
};
const kpi = (name: string | RegExp) => screen.getByRole('group', { name });
const openDrawer = async (path = '/employees?employee=EMP-003') => {
  await openEmployees(path);
  const d = await screen.findByRole('dialog', { name: 'Pooja Patil' });
  await within(d).findByText('Nov 2026 salary');
  return d;
};

describe('Employees & salary — Owner (03 C.13)', () => {
  it('shows the KPIs, chips and a row as designed', async () => {
    me('owner');
    employees();
    await openEmployees();
    expect(kpi('Active staff')).toHaveTextContent('0 inactive · 1 with POS login');
    expect(kpi('Monthly payroll')).toHaveTextContent('₹13,000');
    expect(kpi('Monthly payroll')).toHaveTextContent('fixed salaries before deductions');
    expect(kpi('Paid · Nov 2026')).toHaveTextContent('0 of 1');
    expect(kpi('Paid · Nov 2026')).toHaveTextContent('salary due by 05-12-2026');
    expect(kpi('Still to pay')).toHaveTextContent('₹4,000');
    expect(kpi('Still to pay')).toHaveTextContent('1 people · partial or pending');
    expect(screen.getByText('Nov 2026 salary')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Partial 1' })).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /Pooja Patil/ });
    expect(row).toHaveTextContent('EMP-003');
    expect(row).toHaveTextContent('POS CSH-002');
    expect(row).toHaveTextContent('Cashier');
    expect(row).toHaveTextContent('01-06-2025');
    expect(row).toHaveTextContent('₹13,000');
    expect(row).toHaveTextContent('Partial');
    expect(row).toHaveTextContent('₹4,000 left');
    expect(screen.getByRole('button', { name: 'Add employee' })).toBeInTheDocument();
  });

  it('filters by pay status and searches on the server', async () => {
    me('owner');
    const queries = employees();
    await openEmployees();
    fireEvent.click(screen.getByRole('radio', { name: 'Partial 1' }));
    await waitFor(() => {
      expect(queries.at(-1)?.get('payStatus')).toBe('partial');
    });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Name, role, ID or mobile' }), {
      target: { value: 'poo' },
    });
    await waitFor(() => {
      expect(queries.at(-1)?.get('q')).toBe('poo');
    });
  });

  it('opens the drawer with the salary card, advance and details', async () => {
    me('owner');
    employees();
    await openEmployees();
    fireEvent.click(screen.getByRole('link', { name: 'Pooja Patil' }));
    const d = await screen.findByRole('dialog', { name: 'Pooja Patil' });
    expect(await within(d).findByText('EMP-003 · Cashier · Active')).toBeInTheDocument();
    expect(within(d).getByRole('group', { name: 'Monthly salary' })).toHaveTextContent('₹13,000');
    expect(within(d).getByRole('group', { name: 'Advance outstanding' })).toHaveTextContent(
      '₹1,000 / month from salary',
    );
    expect(within(d).getByText('Paid ₹8,000 of ₹12,000 · due 05-12-2026')).toBeInTheDocument();
    expect(within(d).getByText('Advance recovery · deducted on payment')).toBeInTheDocument();
    expect(within(d).getByText('− ₹1,000')).toBeInTheDocument();
    expect(
      within(d).getByText('₹2,000 outstanding · ₹1,000 deducted each month'),
    ).toBeInTheDocument();
    expect(within(d).getByText('HDFC •••• 2207')).toBeInTheDocument();
    expect(within(d).getByText('CSH-002 · Cashier')).toBeInTheDocument();
    const history = within(d).getByRole('table', { name: 'Salary payment history' });
    expect(within(history).getByRole('row', { name: /SAL-00031|UPI transfer/ })).toHaveTextContent(
      '₹8,000',
    );
  });

  it('pays salary: defaults, the "left" cap, then a keyed request and toast', async () => {
    me('owner');
    employees();
    const bodies: { body: PayEmployeeRequest; key: string | null }[] = [];
    server.use(
      http.post(`${API}/employees/:code/payments`, async ({ request }) => {
        bodies.push({
          body: PayEmployeeRequest.parse(await request.json()),
          key: request.headers.get('idempotency-key'),
        });
        return HttpResponse.json(payrollFixtures.paySalaryResponse, { status: 201 });
      }),
    );
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Pay ₹4,000' }));
    const form = within(d).getByRole('form', { name: 'Pay' });
    expect(within(form).getByRole('radio', { name: 'Salary' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(form).getByRole('textbox', { name: 'Amount' })).toHaveValue('4000');
    expect(within(form).getByRole('radio', { name: 'UPI' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.change(within(form).getByRole('textbox', { name: 'Amount' }), {
      target: { value: '4500' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm payment · ₹4,500' }));
    expect(
      within(form).getByText('Only ₹4,000 of Nov 2026 salary is left. Pay the extra as Bonus.'),
    ).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
    fireEvent.change(within(form).getByRole('textbox', { name: 'Amount' }), {
      target: { value: '4000' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm payment · ₹4,000' }));
    expect(await screen.findByText('Salary ₹4,000 paid to Pooja')).toBeInTheDocument();
    expect(bodies[0]?.body).toEqual({ kind: 'salary', amountPaise: 400_000, mode: 'upi' });
    expect(bodies[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('caps an advance at one month’s salary and explains the recovery', async () => {
    me('owner');
    employees();
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Pay ₹4,000' }));
    const form = within(d).getByRole('form', { name: 'Pay' });
    fireEvent.click(within(form).getByRole('radio', { name: 'Advance' }));
    fireEvent.change(within(form).getByRole('textbox', { name: 'Amount' }), {
      target: { value: '' },
    });
    expect(within(form).getByText('Booked under Staff advances in expenses')).toBeInTheDocument();
    fireEvent.change(within(form).getByRole('textbox', { name: 'Amount' }), {
      target: { value: '3000' },
    });
    fireEvent.click(within(form).getByRole('radio', { name: '3 months' }));
    expect(
      within(form).getByText(
        '₹1,000 a month will be deducted from salary · booked under Staff advances in expenses',
      ),
    ).toBeInTheDocument();
    fireEvent.change(within(form).getByRole('textbox', { name: 'Amount' }), {
      target: { value: '14000' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm payment · ₹14,000' }));
    expect(
      within(form).getByText('An advance can’t be more than one month’s salary (₹13,000).'),
    ).toBeInTheDocument();
  });

  it('shows the server message for a refused salary and toasts a closed month', async () => {
    me('owner');
    employees();
    server.use(
      http.post(`${API}/employees/:code/payments`, () =>
        failure(
          422,
          'SALARY_ALREADY_PAID',
          'Nov 2026 salary is already fully paid. Use Advance or Bonus.',
        ),
      ),
    );
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Pay ₹4,000' }));
    const form = within(d).getByRole('form', { name: 'Pay' });
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm payment · ₹4,000' }));
    expect(
      await within(form).findByText('Nov 2026 salary is already fully paid. Use Advance or Bonus.'),
    ).toBeInTheDocument();
    server.use(
      http.post(`${API}/employees/:code/payments`, () =>
        failure(409, 'NO_OPEN_PAY_PERIOD', 'Open the next pay month first.'),
      ),
    );
    fireEvent.click(within(form).getByRole('radio', { name: 'Bonus' }));
    fireEvent.change(within(form).getByRole('textbox', { name: 'Amount' }), {
      target: { value: '500' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm payment · ₹500' }));
    expect(await screen.findByText('Open the next pay month first.')).toBeInTheDocument();
  });

  it('opens the next pay month after a confirm', async () => {
    me('owner');
    employees();
    const bodies: OpenPayPeriodRequest[] = [];
    server.use(
      http.post(`${API}/pay-periods`, async ({ request }) => {
        bodies.push(OpenPayPeriodRequest.parse(await request.json()));
        return HttpResponse.json(payrollFixtures.payPeriod, { status: 201 });
      }),
    );
    await openEmployees();
    fireEvent.click(await screen.findByRole('button', { name: 'Open Dec 2026' }));
    const confirm = await screen.findByRole('dialog', { name: 'Open Dec 2026 payroll?' });
    expect(
      within(confirm).getByText(
        'Nov 2026 closes. Salary still unpaid for Nov 2026 stays in history and is not carried over.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Open Dec 2026' }));
    expect(await screen.findByText('Pay month Dec 2026 opened')).toBeInTheDocument();
    expect(bodies).toEqual([{ month: '2026-12-01' }]);
  });

  it('says when no pay month is open', async () => {
    me('owner');
    employees({ list: { ...list, summary: { ...list.summary, payPeriod: null } } });
    await openEmployees();
    expect(kpi('Paid')).toHaveTextContent('—');
    expect(kpi('Paid')).toHaveTextContent('No pay month open');
    expect(
      await screen.findByText('No pay month is open. Open Dec 2026 to record salaries.'),
    ).toBeInTheDocument();
  });

  it('adds an employee and shows the POS PIN once', async () => {
    me('owner');
    employees();
    const bodies: AddEmployeeRequest[] = [];
    server.use(
      http.post(`${API}/employees`, async ({ request }) => {
        bodies.push(AddEmployeeRequest.parse(await request.json()));
        return HttpResponse.json(employeesFixtures.addResponse, { status: 201 });
      }),
    );
    const { router } = await openEmployees();
    fireEvent.click(screen.getByRole('button', { name: 'Add employee' }));
    const modal = await screen.findByRole('dialog', { name: 'Add employee' });
    expect(
      within(modal).getByText(
        'An employee ID is created on save. Cashiers can get a POS login straight away.',
      ),
    ).toBeInTheDocument();
    expect(within(modal).getByRole('switch', { name: 'Create POS login' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.click(within(modal).getByRole('button', { name: 'Add employee' }));
    expect(within(modal).getByText('Enter the full name.')).toBeInTheDocument();
    fireEvent.change(within(modal).getByRole('textbox', { name: 'Full name' }), {
      target: { value: 'Imran Shaikh' },
    });
    fireEvent.change(within(modal).getByRole('textbox', { name: 'Mobile' }), {
      target: { value: '98200 44555' },
    });
    fireEvent.change(within(modal).getByRole('textbox', { name: 'Monthly salary (₹)' }), {
      target: { value: '12000' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Add employee' }));
    const pin = await screen.findByRole('alertdialog', { name: 'Imran Shaikh added · EMP-007' });
    expect(within(pin).getByText('POS login CSH-005 · Cashier')).toBeInTheDocument();
    expect(within(pin).getByLabelText('PIN 4 8 2 7')).toBeInTheDocument();
    expect(router.state.location.search).not.toContain('4827');
    expect(bodies[0]).toMatchObject({
      name: 'Imran Shaikh',
      mobile: '9820044555',
      monthlySalaryPaise: 1_200_000,
      designation: 'cashier',
      createPosLogin: true,
    });
    fireEvent.click(within(pin).getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });

  it('edits details with If-Match and names the new salary', async () => {
    me('owner');
    employees();
    const calls: { body: UpdateEmployeeRequest; ifMatch: string | null }[] = [];
    server.use(
      http.patch(`${API}/employees/:code`, async ({ request }) => {
        calls.push({
          body: UpdateEmployeeRequest.parse(await request.json()),
          ifMatch: request.headers.get('if-match'),
        });
        return HttpResponse.json(employeesFixtures.updateResponse);
      }),
    );
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Edit' }));
    const card = within(d).getByRole('form', { name: 'Edit details' });
    fireEvent.change(within(card).getByRole('textbox', { name: 'Monthly salary (₹)' }), {
      target: { value: '14000' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Pooja updated · new salary ₹14,000')).toBeInTheDocument();
    expect(calls).toEqual([
      { body: { monthlySalaryPaise: 1_400_000 }, ifMatch: `"${String(detail.version)}"` },
    ]);
  });

  it('asks before making an employee with an active POS login inactive', async () => {
    me('owner');
    employees();
    server.use(
      http.patch(`${API}/employees/:code`, () =>
        HttpResponse.json({
          employee: { ...employeesFixtures.list.items[0], status: 'inactive' },
          cashierDisabled: true,
        }),
      ),
    );
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Edit' }));
    const card = within(d).getByRole('form', { name: 'Edit details' });
    fireEvent.click(within(card).getByRole('switch', { name: 'Active employee' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Save changes' }));
    const confirm = await screen.findByRole('dialog', { name: 'Mark Pooja Patil inactive?' });
    expect(
      within(confirm).getByText(
        'POS login CSH-002 is disabled and Pooja is signed out of every counter. Making them active again does not turn the login back on.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Mark inactive' }));
    expect(
      await screen.findByText('Pooja updated · POS login CSH-002 disabled'),
    ).toBeInTheDocument();
  });

  it('pays an advance from the drawer with the plan line', async () => {
    const consoleErrors = vi.spyOn(console, 'error');
    me('owner');
    employees();
    const bodies: PayAdvanceRequest[] = [];
    server.use(
      http.post(`${API}/advances`, async ({ request }) => {
        bodies.push(PayAdvanceRequest.parse(await request.json()));
        return HttpResponse.json(
          {
            advance: {
              code: 'ADV-008',
              amountPaise: 200_000,
              reason: 'Medical',
              recoveryMonths: 2,
              perMonthPaise: 100_000,
            },
            payment: { code: 'SAL-00032' },
            employee: { code: 'EMP-003', advanceBalancePaise: 300_000, advanceEmiPaise: 200_000 },
          },
          { status: 201 },
        );
      }),
    );
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Pay advance' }));
    const modal = await screen.findByRole('dialog', { name: 'Pay advance' });
    expect(
      within(modal).getByText('Booked under Staff advances in expenses and recovered from salary.'),
    ).toBeInTheDocument();
    // The drawer stays one drawer under the modal (no sibling key collision).
    expect(screen.getAllByRole('dialog', { name: 'Pooja Patil' })).toHaveLength(1);
    expect(screen.getAllByRole('region', { name: 'Salary advance' })).toHaveLength(1);
    await waitFor(() => {
      expect(within(modal).getByRole('combobox', { name: 'Employee' })).toHaveValue('EMP-003');
    });
    expect(
      within(modal).getByText('Salary ₹13,000 · advance running ₹1,000 (₹1,000 / month)'),
    ).toBeInTheDocument();
    expect(within(modal).getByText('Pick how many months to recover it over.')).toBeInTheDocument();
    expect(within(modal).getByRole('radio', { name: '2 months' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.change(within(modal).getByRole('textbox', { name: 'Amount' }), {
      target: { value: '2000' },
    });
    expect(
      within(modal).getByText('₹1,000 a month deducted from salary · net salary becomes ₹11,000'),
    ).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Pay advance · ₹2,000' }));
    expect(within(modal).getByText('Add a short reason.')).toBeInTheDocument();
    fireEvent.change(within(modal).getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'Medical' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Pay advance · ₹2,000' }));
    expect(
      await screen.findByText('Advance ₹2,000 paid to Pooja · ₹1,000 / month from salary'),
    ).toBeInTheDocument();
    expect(bodies[0]).toEqual({
      employeeCode: 'EMP-003',
      amountPaise: 200_000,
      reason: 'Medical',
      recoveryMonths: 2,
      mode: 'upi',
    });
    // The drawer and the modal are siblings: they must never share a React key.
    expect(consoleErrors.mock.calls.flat().join(' ')).not.toMatch(/same key/);
    consoleErrors.mockRestore();
  });
});

describe('Employees & salary — Manager (amounts masked)', () => {
  it('masks every amount and hides owner controls', async () => {
    me('manager');
    employees({ list: managerList, detail: managerDetail });
    server.use(
      http.get(`${API}/advances/employee-options`, () =>
        HttpResponse.json(payrollFixtures.employeeOptionsForManager),
      ),
    );
    await openEmployees();
    expect(kpi('Monthly payroll')).toHaveTextContent('₹ ••••');
    expect(kpi('Still to pay')).toHaveTextContent('₹ ••••');
    const row = screen.getByRole('row', { name: /Pooja Patil/ });
    expect(row).toHaveTextContent('₹ ••••');
    expect(row).not.toHaveTextContent('left');
    expect(screen.queryByRole('button', { name: 'Add employee' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Open / })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Pooja Patil' }));
    const d = await screen.findByRole('dialog', { name: 'Pooja Patil' });
    expect(
      await within(d).findByText('Only the owner can see amounts and pay salaries.'),
    ).toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: /^Pay ₹/ })).not.toBeInTheDocument();
    expect(within(d).getByRole('group', { name: 'Monthly salary' })).toHaveTextContent('₹ ••••');
    expect(
      within(d).getByText('₹ •••• outstanding · ₹ •••• deducted each month'),
    ).toBeInTheDocument();
    expect(within(d).queryByText(/₹\d/)).not.toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Pay advance' })).toBeInTheDocument();
  });
});

describe('review fixes (milestone 6 review)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the pay form (and its key) when a refresh fails after "No connection"', async () => {
    me('owner');
    employees();
    const keys: (string | null)[] = [];
    let offline = false;
    server.use(
      http.post(`${API}/employees/:code/payments`, ({ request }) => {
        keys.push(request.headers.get('idempotency-key'));
        if (keys.length === 1) {
          offline = true;
          return HttpResponse.error();
        }
        return HttpResponse.json(payrollFixtures.paySalaryResponse, { status: 201 });
      }),
      http.get(`${API}/employees/:code`, () =>
        offline ? HttpResponse.error() : HttpResponse.json(detail),
      ),
    );
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Pay ₹4,000' }));
    const form = within(d).getByRole('form', { name: 'Pay' });
    fireEvent.click(within(form).getByRole('radio', { name: 'Bonus' }));
    fireEvent.change(within(form).getByRole('textbox', { name: 'Amount' }), {
      target: { value: '2000' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm payment · ₹2,000' }));
    expect(
      await screen.findByText('No connection. Check the internet and try again.'),
    ).toBeInTheDocument();
    // The background refresh fails too (two retries); the drawer must keep its content.
    await new Promise((r) => setTimeout(r, 2_600));
    expect(within(d).getByRole('form', { name: 'Pay' })).toBeInTheDocument();
    offline = false;
    fireEvent.click(within(d).getByRole('button', { name: 'Confirm payment · ₹2,000' }));
    expect(await screen.findByText('Bonus ₹2,000 paid to Pooja')).toBeInTheDocument();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  }, 12_000);

  it('asks "Discard changes?" before closing a changed edit card', async () => {
    me('owner');
    employees();
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Edit' }));
    const card = within(d).getByRole('form', { name: 'Edit details' });
    fireEvent.change(within(card).getByRole('textbox', { name: 'Weekly off' }), {
      target: { value: 'Monday' },
    });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    const confirm = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(
      within(confirm).getByText('Your changes to this employee are not saved.'),
    ).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(within(card).getByRole('textbox', { name: 'Weekly off' })).toHaveValue('Monday');
    fireEvent.click(within(card).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole('button', {
        name: 'Discard',
      }),
    );
    await waitFor(() => {
      expect(within(d).queryByRole('form', { name: 'Edit details' })).not.toBeInTheDocument();
    });
  });

  it('does not offer a pay month that has not started', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T06:00:00Z'));
    me('owner');
    employees();
    server.use(
      http.get(`${API}/pay-periods`, () =>
        HttpResponse.json({
          items: [{ month: '2026-12-01', dueOn: '2027-01-05', closedAt: null, isCurrent: true }],
        }),
      ),
    );
    await openEmployees();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Open Jan 2027' })).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /^Open / })).not.toBeInTheDocument();
  });

  it('says the employee list could not load instead of looking empty', async () => {
    me('owner');
    employees();
    server.use(
      http.get(`${API}/advances/employee-options`, () =>
        failure(500, 'INTERNAL', 'Something went wrong. Try again.'),
      ),
    );
    await openEmployees('/employees?advance=new');
    const modal = await screen.findByRole('dialog', { name: 'Pay advance' });
    expect(
      await within(modal).findByText("Couldn't load this.", {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(within(modal).queryByRole('combobox', { name: 'Employee' })).toBeNull();
  }, 10_000);
});

// A longer number would be cut to its last 10 digits before saving, so a different number would be
// saved with no error (BUG-001 follow-up in BUGS.md).
describe('mobile boxes take no more than 10 digits (BUG-001 follow-up)', () => {
  it('Add employee', async () => {
    me('owner');
    employees();
    await openEmployees();
    fireEvent.click(screen.getByRole('button', { name: 'Add employee' }));
    const modal = await screen.findByRole('dialog', { name: 'Add employee' });
    const box = within(modal).getByRole('textbox', { name: 'Mobile' });
    fireEvent.change(box, { target: { value: '9909779160000' } });
    expect(box).toHaveValue('9909779160');
    fireEvent.change(box, { target: { value: '+91 98200 44555 6' } });
    expect(box).toHaveValue('+91 98200 44555 ');
  });

  it('Edit details', async () => {
    me('owner');
    employees();
    const d = await openDrawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Edit' }));
    const card = within(d).getByRole('form', { name: 'Edit details' });
    const box = within(card).getByRole('textbox', { name: 'Mobile' });
    fireEvent.change(box, { target: { value: '9909779160000' } });
    expect(box).toHaveValue('9909779160');
  });
});
