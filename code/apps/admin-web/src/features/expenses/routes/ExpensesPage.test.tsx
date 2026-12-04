import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { SetAdvanceEmiRequest, UpdateExpenseBudgetsRequest } from '@vp/admin-contracts';
import {
  authFixtures,
  employeesFixtures,
  expensesFixtures,
  payrollFixtures,
} from '@vp/admin-contracts/fixtures';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

function expenses() {
  server.use(
    http.get(`${API}/expense-categories`, () =>
      HttpResponse.json(expensesFixtures.categoriesResponse),
    ),
    http.get(`${API}/expenses/overview`, () =>
      HttpResponse.json(expensesFixtures.overviewResponse),
    ),
    http.get(`${API}/expense-budgets`, () => HttpResponse.json(expensesFixtures.budgetsResponse)),
    http.get(`${API}/advances/running`, () => HttpResponse.json(payrollFixtures.running)),
    http.get(`${API}/advances`, () => HttpResponse.json(payrollFixtures.advances)),
    http.get(`${API}/employees/:code`, () => HttpResponse.json(employeesFixtures.detail)),
  );
}

const openExpenses = async (path = '/expenses') => {
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Expenses & advances' });
  return view;
};
const card = (name: string | RegExp) => screen.getByRole('region', { name });

describe('Expenses — Overview (03 C.14)', () => {
  it('shows the KPIs, spending vs budget, bills, advances, chart and recent entries', async () => {
    me('owner');
    expenses();
    await openExpenses();
    const spent = await screen.findByRole('group', { name: 'Spent · Nov 2026' });
    expect(spent).toHaveTextContent('₹8,000');
    expect(spent).toHaveTextContent('1 payments');
    expect(screen.getByRole('group', { name: 'Stock purchases' })).toHaveTextContent(
      '0% of spending · mandi & suppliers',
    );
    expect(screen.getByRole('group', { name: 'Bills to pay' })).toHaveTextContent(
      '1 bill · next due 22-11-2026',
    );
    expect(screen.getByRole('group', { name: 'Advances outstanding' })).toHaveTextContent(
      '1 staff · recovered from salary',
    );
    const budget = card('Spending vs budget · Nov 2026');
    expect(budget).toHaveTextContent('₹8,000 of ₹1,76,000 budget used · 5%');
    expect(within(budget).getByText('9% of ₹86,000')).toBeInTheDocument();
    expect(within(budget).getByText('recovered from salary')).toBeInTheDocument();
    const bills = card(/^Bills to pay/);
    expect(bills).toHaveTextContent('₹9,800 pending');
    expect(bills).toHaveTextContent('Due 22-11-2026 · Mandi & suppliers');
    expect(card('Running advances')).toHaveTextContent('₹1,000 / month from salary · 1 left');
    expect(screen.getByRole('img', { name: /Spending in the last 3 months/ })).toBeInTheDocument();
    expect(card('Recent expenses')).toHaveTextContent('05-11-2026 · Salaries & wages · UPI');
  });

  it('routes the shortcuts: Mark paid, Open, See all, a payroll row and Pay advance', async () => {
    me('owner');
    expenses();
    const { router } = await openExpenses();
    const bills = await screen.findByRole('region', { name: /^Bills to pay/ });
    fireEvent.click(within(bills).getByRole('button', { name: 'Mark paid' }));
    expect(router.state.location.search).toContain('pay=EXP-0039');
    expect(await screen.findByRole('dialog', { name: 'Pay bill · EXP-0039' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    fireEvent.click(within(card('Recent expenses')).getByRole('button', { name: /Pooja Patil/ }));
    expect(await screen.findByRole('dialog', { name: 'Pooja Patil' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pay advance' }));
    expect(await screen.findByRole('dialog', { name: 'Pay advance' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.click(within(card('Running advances')).getByRole('button', { name: 'Open' }));
    expect(router.state.location.search).toContain('tab=advances');
  });

  it('edits the monthly budgets (Owner)', async () => {
    me('owner');
    expenses();
    const bodies: UpdateExpenseBudgetsRequest[] = [];
    server.use(
      http.put(`${API}/expense-budgets`, async ({ request }) => {
        bodies.push(UpdateExpenseBudgetsRequest.parse(await request.json()));
        return HttpResponse.json(expensesFixtures.budgetsResponse);
      }),
    );
    await openExpenses();
    const budget = await screen.findByRole('region', { name: 'Spending vs budget · Nov 2026' });
    const edit = within(budget).getByRole('button', { name: 'Edit budgets' });
    await waitFor(() => {
      expect(edit).toBeEnabled();
    });
    fireEvent.click(edit);
    const mandi = await within(budget).findByRole('textbox', {
      name: 'Budget for Mandi & suppliers',
    });
    expect(mandi).toHaveValue('95000');
    expect(within(budget).queryByRole('textbox', { name: 'Budget for Staff advances' })).toBeNull();
    fireEvent.change(mandi, { target: { value: '96000' } });
    fireEvent.click(within(budget).getByRole('button', { name: 'Save budgets' }));
    expect(await screen.findByText('Monthly budgets saved')).toBeInTheDocument();
    // Every editable category, in the overview's (server) row order.
    expect(bodies[0]?.items).toEqual([
      { categoryId: 2, monthlyBudgetPaise: 8_600_000 },
      { categoryId: 1, monthlyBudgetPaise: 9_600_000 },
    ]);
  });
});

describe('Expenses — Staff advances tab', () => {
  it('shows the KPIs, running advances with steppers and the history', async () => {
    me('owner');
    expenses();
    const bodies: SetAdvanceEmiRequest[] = [];
    server.use(
      http.put(`${API}/employees/:code/advance-emi`, async ({ request }) => {
        bodies.push(SetAdvanceEmiRequest.parse(await request.json()));
        return HttpResponse.json({ advanceEmiPaise: 133_400, monthsLeft: 3 });
      }),
    );
    await openExpenses('/expenses?tab=advances');
    expect(await screen.findByRole('group', { name: 'Outstanding' })).toHaveTextContent('₹3,500');
    expect(screen.getByRole('group', { name: 'Recovery in Nov 2026 salary' })).toHaveTextContent(
      '₹1,000',
    );
    expect(screen.getByRole('group', { name: 'Staff with an advance' })).toHaveTextContent('1');
    const running = screen.getByRole('table', { name: 'Running advances · recovered from salary' });
    const row = within(running).getByRole('row', { name: /Pooja Patil/ });
    expect(row).toHaveTextContent('₹5,500');
    expect(row).toHaveTextContent('₹2,000');
    expect(row).toHaveTextContent('₹3,500');
    expect(row).toHaveTextContent('₹1,834');
    expect(row).toHaveTextContent('2 months left');
    expect(row).toHaveTextContent('₹1,000 deducted from Nov 2026 salary');
    fireEvent.click(within(row).getByRole('button', { name: 'Less' }));
    await waitFor(() => {
      expect(bodies).toEqual([{ advanceEmiPaise: 133_400 }]);
    });
    const history = screen.getByRole('table', { name: 'Advance history' });
    const entry = await within(history).findByRole('row', { name: /ADV-008/ });
    expect(entry).toHaveTextContent('School fees');
    expect(entry).toHaveTextContent('3 months');
    expect(entry).toHaveTextContent('₹834');
    expect(entry).toHaveTextContent('Cash · Cash voucher');
  });

  it('clamps "More" at the balance', async () => {
    me('owner');
    expenses();
    const bodies: SetAdvanceEmiRequest[] = [];
    server.use(
      http.get(`${API}/advances/running`, () =>
        HttpResponse.json({
          ...payrollFixtures.running,
          items: payrollFixtures.running.items.map((i) => ({ ...i, emiPaise: 330_000 })),
        }),
      ),
      http.put(`${API}/employees/:code/advance-emi`, async ({ request }) => {
        bodies.push(SetAdvanceEmiRequest.parse(await request.json()));
        return HttpResponse.json({ advanceEmiPaise: 350_000, monthsLeft: 1 });
      }),
    );
    await openExpenses('/expenses?tab=advances');
    const running = await screen.findByRole('table', {
      name: 'Running advances · recovered from salary',
    });
    fireEvent.click(within(running).getByRole('button', { name: 'More' }));
    await waitFor(() => {
      expect(bodies).toEqual([{ advanceEmiPaise: 350_000 }]);
    });
  });
});

describe('Expenses — Manager', () => {
  it('has no budget editor and no EMI steppers', async () => {
    me('manager');
    expenses();
    await openExpenses();
    const budget = await screen.findByRole('region', { name: 'Spending vs budget · Nov 2026' });
    expect(within(budget).queryByRole('button', { name: 'Edit budgets' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Staff advances' }));
    const running = await screen.findByRole('table', {
      name: 'Running advances · recovered from salary',
    });
    expect(within(running).queryByRole('button', { name: 'Less' })).toBeNull();
  });
});

describe('review fixes (milestone 7a review)', () => {
  it('edits budgets from the overview rows even when categories fail to load', async () => {
    me('owner');
    expenses();
    const bodies: UpdateExpenseBudgetsRequest[] = [];
    server.use(
      http.get(`${API}/expense-categories`, () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN_X', message: 'x', requestId: 'r' } },
          { status: 400 },
        ),
      ),
      http.put(`${API}/expense-budgets`, async ({ request }) => {
        bodies.push(UpdateExpenseBudgetsRequest.parse(await request.json()));
        return HttpResponse.json(expensesFixtures.budgetsResponse);
      }),
    );
    await openExpenses();
    const recent = await screen.findByRole('region', { name: 'Recent expenses' });
    expect(recent).toHaveTextContent('05-11-2026 · Salaries & wages · UPI');
    const budget = card('Spending vs budget · Nov 2026');
    const edit = within(budget).getByRole('button', { name: 'Edit budgets' });
    await waitFor(() => {
      expect(edit).toBeEnabled();
    });
    fireEvent.click(edit);
    expect(
      within(budget).getByRole('textbox', { name: 'Budget for Mandi & suppliers' }),
    ).toHaveValue('95000');
    fireEvent.click(within(budget).getByRole('button', { name: 'Save budgets' }));
    await waitFor(() => {
      expect(bodies[0]?.items).toEqual([
        { categoryId: 2, monthlyBudgetPaise: 8_600_000 },
        { categoryId: 1, monthlyBudgetPaise: 9_500_000 },
      ]);
    });
  });

  it('says why a budget save was refused', async () => {
    me('owner');
    expenses();
    server.use(
      http.put(`${API}/expense-budgets`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION_FAILED',
              message: 'Enter a budget of ₹0 or more.',
              requestId: 'r',
            },
          },
          { status: 400 },
        ),
      ),
    );
    await openExpenses();
    const budget = await screen.findByRole('region', { name: 'Spending vs budget · Nov 2026' });
    const edit = within(budget).getByRole('button', { name: 'Edit budgets' });
    await waitFor(() => {
      expect(edit).toBeEnabled();
    });
    fireEvent.click(edit);
    fireEvent.click(within(budget).getByRole('button', { name: 'Save budgets' }));
    expect(await screen.findByText('Enter a budget of ₹0 or more.')).toBeInTheDocument();
  });

  it('keeps the EMI steppers busy until the list has the new value', async () => {
    me('owner');
    expenses();
    let emi = 183_400;
    const bodies: SetAdvanceEmiRequest[] = [];
    server.use(
      http.get(`${API}/advances/running`, async () => {
        await delay(150);
        return HttpResponse.json({
          ...payrollFixtures.running,
          items: payrollFixtures.running.items.map((i) => ({ ...i, emiPaise: emi })),
        });
      }),
      http.put(`${API}/employees/:code/advance-emi`, async ({ request }) => {
        const body = SetAdvanceEmiRequest.parse(await request.json());
        bodies.push(body);
        emi = body.advanceEmiPaise;
        return HttpResponse.json({ advanceEmiPaise: emi, monthsLeft: 2 });
      }),
    );
    await openExpenses('/expenses?tab=advances');
    const running = await screen.findByRole('table', {
      name: 'Running advances · recovered from salary',
    });
    const more = await within(running).findByRole('button', { name: 'More' });
    fireEvent.click(more);
    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });
    fireEvent.click(more);
    await new Promise((r) => setTimeout(r, 400));
    fireEvent.click(within(running).getByRole('button', { name: 'More' }));
    await waitFor(() => {
      expect(bodies).toHaveLength(2);
    });
    expect(bodies.map((b) => b.advanceEmiPaise)).toEqual([233_400, 283_400]);
  });

  it('says why an EMI change was refused', async () => {
    me('owner');
    expenses();
    server.use(
      http.put(`${API}/employees/:code/advance-emi`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'EMI_OUT_OF_RANGE',
              message: 'Pick a deduction up to the balance.',
              requestId: 'r',
            },
          },
          { status: 422 },
        ),
      ),
    );
    await openExpenses('/expenses?tab=advances');
    const running = await screen.findByRole('table', {
      name: 'Running advances · recovered from salary',
    });
    fireEvent.click(await within(running).findByRole('button', { name: 'Less' }));
    expect(await screen.findByText('Pick a deduction up to the balance.')).toBeInTheDocument();
  });

  it('does not show loading KPIs when the advances list failed', async () => {
    me('owner');
    expenses();
    server.use(
      http.get(`${API}/advances/running`, () =>
        HttpResponse.json(
          { error: { code: 'BAD', message: 'x', requestId: 'r' } },
          { status: 400 },
        ),
      ),
    );
    await openExpenses('/expenses?tab=advances');
    expect(await screen.findByText("Couldn't load this.")).toBeInTheDocument();
    expect(screen.queryByTestId('kpi-skeleton')).toBeNull();
  });

  it('keeps the overview on screen with a notice when a refresh fails', async () => {
    me('owner');
    expenses();
    const { client } = await openExpenses();
    await screen.findByRole('group', { name: 'Spent · Nov 2026' });
    server.use(
      http.get(`${API}/expenses/overview`, () =>
        HttpResponse.json(
          { error: { code: 'BAD', message: 'x', requestId: 'r' } },
          { status: 400 },
        ),
      ),
    );
    await client.invalidateQueries({ queryKey: ['expenses'] });
    expect(await screen.findByText("Showing saved data. Couldn't refresh.")).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Spent · Nov 2026' })).toBeInTheDocument();
  });

  it('Mark paid replaces an open expense param (one form at a time)', async () => {
    me('owner');
    expenses();
    const { router } = await openExpenses('/expenses?expense=EXP-0001');
    const bills = await screen.findByRole('region', { name: /^Bills to pay/ });
    fireEvent.click(within(bills).getByRole('button', { name: 'Mark paid' }));
    await waitFor(() => {
      expect(router.state.location.search).toContain('pay=EXP-0039');
    });
    expect(router.state.location.search).not.toContain('expense=');
  });
});
