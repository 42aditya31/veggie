import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  CreateExpenseRequest,
  MarkExpensePaidRequest,
  UpdateExpenseRequest,
} from '@vp/admin-contracts';
import {
  authFixtures,
  employeesFixtures,
  expensesFixtures,
  payrollFixtures,
} from '@vp/admin-contracts/fixtures';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ImageResize from '@/shared/lib/image-resize';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

// jsdom has no canvas: the picked file is "resized" to itself, optionally held back by a gate.
const resizeGate = vi.hoisted(() => ({ wait: Promise.resolve() }));
vi.mock('@/shared/lib/image-resize', async (original) => ({
  ...(await original<typeof ImageResize>()),
  resizeImage: async (file: File) => {
    await resizeGate.wait;
    return file;
  },
}));

const API = '*/api/admin/v1';
const bill = expensesFixtures.detailResponse;

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

function expenses() {
  const listQueries: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/expense-categories`, () =>
      HttpResponse.json(expensesFixtures.categoriesResponse),
    ),
    http.get(`${API}/expenses/overview`, () =>
      HttpResponse.json(expensesFixtures.overviewResponse),
    ),
    http.get(`${API}/expense-budgets`, () => HttpResponse.json(expensesFixtures.budgetsResponse)),
    http.get(`${API}/advances/running`, () => HttpResponse.json(payrollFixtures.running)),
    http.get(`${API}/expenses`, ({ request }) => {
      listQueries.push(new URL(request.url).searchParams);
      return HttpResponse.json(expensesFixtures.listResponse);
    }),
    http.get(`${API}/expenses/:code`, ({ params }) =>
      HttpResponse.json({ ...bill, code: String(params.code) }),
    ),
    http.get(`${API}/employees/:code`, () => HttpResponse.json(employeesFixtures.detail)),
  );
  return listQueries;
}

const failure = (status: number, code: string, message: string) =>
  HttpResponse.json({ error: { code, message, requestId: 'r' } }, { status });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-17T06:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const openPage = async (path: string) => {
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Expenses & advances' });
  return view;
};
const field = (scope: HTMLElement, name: string) => within(scope).getByRole('textbox', { name });

describe('All expenses tab (03 C.14)', () => {
  it('filters on the server and lists the book with its summary', async () => {
    me('owner');
    const queries = expenses();
    await openPage('/expenses?tab=list');
    const table = await screen.findByRole('table', { name: 'Expenses' });
    const dairy = await within(table).findByRole('row', { name: /Shree Dairy/ });
    expect(dairy).toHaveTextContent('EXP-0039');
    expect(dairy).toHaveTextContent('INV-2231');
    expect(dairy).toHaveTextContent('Anil Shah');
    expect(dairy).toHaveTextContent('Due 22-11-2026');
    const salary = within(table).getByRole('row', { name: /Pooja Patil/ });
    expect(salary).toHaveTextContent('From Employees & salary');
    expect(salary).toHaveTextContent('Payroll');
    expect(screen.getByText('2 entries · ₹8,000 paid · ₹9,800 to pay')).toBeInTheDocument();
    expect(
      screen.getByText('Salaries and advances come in automatically from Employees & salary.'),
    ).toBeInTheDocument();
    expect(queries.at(-1)?.get('month')).toBe('2026-11');
    fireEvent.click(screen.getByRole('radio', { name: 'To pay' }));
    await waitFor(() => {
      expect(queries.at(-1)?.get('status')).toBe('unpaid');
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Oct 2026' }));
    await waitFor(() => {
      expect(queries.at(-1)?.get('month')).toBe('2026-10');
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), {
      target: { value: '1' },
    });
    await waitFor(() => {
      expect(queries.at(-1)?.get('categoryId')).toBe('1');
    });
  });

  it('opens a manual row in the form and a payroll row in the employee drawer', async () => {
    me('owner');
    expenses();
    await openPage('/expenses?tab=list');
    const table = await screen.findByRole('table', { name: 'Expenses' });
    fireEvent.click(
      await within(table).findByRole('link', { name: 'Shree Dairy · 15-day credit' }),
    );
    expect(await screen.findByRole('dialog', { name: 'Expense EXP-0039' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    fireEvent.click(within(table).getByRole('link', { name: 'Pooja Patil · Nov 2026 salary' }));
    expect(await screen.findByRole('dialog', { name: 'Pooja Patil' })).toBeInTheDocument();
  });

  it('exports the filtered book as CSV and says how many rows', async () => {
    me('owner');
    expenses();
    const createObjectURL = vi.fn(() => 'blob:csv');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    server.use(
      http.get(
        `${API}/expenses/export.csv`,
        () =>
          new HttpResponse('date,payee\n', {
            headers: {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': 'attachment; filename="veggie-point-expenses-2026-11.csv"',
              'X-Total-Count': '42',
            },
          }),
      ),
    );
    await openPage('/expenses?tab=list');
    fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText('42 expenses exported')).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('Expense form (03 C.14)', () => {
  it('adds a paid expense with a key and the category toast', async () => {
    me('owner');
    expenses();
    const sent: { body: CreateExpenseRequest; key: string | null }[] = [];
    server.use(
      http.post(`${API}/expenses`, async ({ request }) => {
        sent.push({
          body: CreateExpenseRequest.parse(await request.json()),
          key: request.headers.get('idempotency-key'),
        });
        return HttpResponse.json(expensesFixtures.createBillResponse, { status: 201 });
      }),
    );
    await openPage('/expenses');
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    const modal = await screen.findByRole('dialog', { name: 'Add expense' });
    expect(within(modal).getByRole('radio', { name: 'Already paid' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await waitFor(() => {
      expect(within(modal).getByRole('radio', { name: 'Mandi & suppliers' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });
    expect(within(modal).queryByRole('radio', { name: 'Salaries & wages' })).toBeNull();
    fireEvent.click(within(modal).getByRole('button', { name: 'Save expense' }));
    expect(within(modal).getByText('Enter who was paid or what it was for.')).toBeInTheDocument();
    fireEvent.change(field(modal, 'Paid to / what for'), { target: { value: 'Vashi APMC' } });
    fireEvent.change(field(modal, 'Amount'), { target: { value: '4500' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save expense · ₹4,500' }));
    expect(await screen.findByText('Expense ₹4,500 saved · Mandi & suppliers')).toBeInTheDocument();
    expect(sent[0]?.body).toEqual({
      payee: 'Vashi APMC',
      amountPaise: 450_000,
      date: '2026-11-17',
      status: 'paid',
      categoryId: 1,
      mode: 'cash',
    });
    expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('saves a bill to pay later, refusing a due date before the bill date', async () => {
    me('owner');
    expenses();
    const sent: CreateExpenseRequest[] = [];
    server.use(
      http.post(`${API}/expenses`, async ({ request }) => {
        sent.push(CreateExpenseRequest.parse(await request.json()));
        return HttpResponse.json(expensesFixtures.createBillResponse, { status: 201 });
      }),
    );
    await openPage('/expenses?expense=new');
    const modal = await screen.findByRole('dialog', { name: 'Add expense' });
    fireEvent.click(within(modal).getByRole('radio', { name: 'Bill to pay later' }));
    expect(within(modal).getByLabelText('Bill date')).toHaveValue('2026-11-17');
    expect(within(modal).getByLabelText('Due date')).toHaveValue('2026-11-24');
    fireEvent.change(field(modal, 'Paid to / what for'), { target: { value: 'Shree Dairy' } });
    fireEvent.change(field(modal, 'Amount'), { target: { value: '9800' } });
    fireEvent.change(within(modal).getByLabelText('Due date'), { target: { value: '2026-11-10' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save bill · ₹9,800' }));
    expect(
      within(modal).getByText('The due date can’t be before the bill date.'),
    ).toBeInTheDocument();
    expect(sent).toHaveLength(0);
    fireEvent.change(within(modal).getByLabelText('Due date'), { target: { value: '2026-12-02' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save bill · ₹9,800' }));
    expect(await screen.findByText('Bill ₹9,800 saved · Mandi & suppliers')).toBeInTheDocument();
    expect(sent[0]).toMatchObject({ status: 'unpaid', dueOn: '2026-12-02', date: '2026-11-17' });
  });

  it('marks a bill paid with If-Match and a key; paidOn is today', async () => {
    me('owner');
    expenses();
    const sent: { body: MarkExpensePaidRequest; ifMatch: string | null; key: string | null }[] = [];
    server.use(
      http.post(`${API}/expenses/:code/mark-paid`, async ({ request }) => {
        sent.push({
          body: MarkExpensePaidRequest.parse(await request.json()),
          ifMatch: request.headers.get('if-match'),
          key: request.headers.get('idempotency-key'),
        });
        return HttpResponse.json(expensesFixtures.markPaidResponse);
      }),
    );
    await openPage('/expenses?pay=EXP-0039');
    const modal = await screen.findByRole('dialog', { name: 'Pay bill · EXP-0039' });
    await waitFor(() => {
      expect(within(modal).getByLabelText('Paid on')).toHaveValue('2026-11-17');
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Mark paid · ₹9,800' }));
    expect(
      await screen.findByText('Shree Dairy · 15-day credit marked paid · ₹9,800'),
    ).toBeInTheDocument();
    expect(sent[0]?.body).toEqual({ paidOn: '2026-11-17', mode: 'upi' });
    expect(sent[0]?.ifMatch).toBe(`"${String(bill.version)}"`);
    expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('edits only the changed fields with If-Match; a duplicate is refused with its message', async () => {
    me('owner');
    expenses();
    const sent: UpdateExpenseRequest[] = [];
    server.use(
      http.patch(`${API}/expenses/:code`, async ({ request }) => {
        sent.push(UpdateExpenseRequest.parse(await request.json()));
        if (sent.length === 1) {
          return failure(
            409,
            'POSSIBLE_DUPLICATE_EXPENSE',
            'This looks like EXP-0021, already saved with the same amount and date.',
          );
        }
        return HttpResponse.json({ ...expensesFixtures.createBillResponse, note: 'half' });
      }),
    );
    await openPage('/expenses?expense=EXP-0039');
    const modal = await screen.findByRole('dialog', { name: 'Expense EXP-0039' });
    await waitFor(() => {
      expect(field(modal, 'Paid to / what for')).toHaveValue('Shree Dairy · 15-day credit');
    });
    fireEvent.change(field(modal, 'Note (optional)'), { target: { value: 'half' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save changes' }));
    expect(
      await within(modal).findByText(
        'This looks like EXP-0021, already saved with the same amount and date.',
      ),
    ).toBeInTheDocument();
    fireEvent.change(field(modal, 'Note (optional)'), { target: { value: 'half paid' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Expense EXP-0039 updated')).toBeInTheDocument();
    expect(sent.at(-1)).toEqual({ note: 'half paid' });
  });

  it('deletes only on the second press (Owner)', async () => {
    me('owner');
    expenses();
    const deleted: (string | null)[] = [];
    server.use(
      http.delete(`${API}/expenses/:code`, ({ request }) => {
        deleted.push(request.headers.get('if-match'));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await openPage('/expenses?expense=EXP-0039');
    const modal = await screen.findByRole('dialog', { name: 'Expense EXP-0039' });
    const button = await within(modal).findByRole('button', { name: 'Delete' });
    fireEvent.click(button);
    expect(deleted).toHaveLength(0);
    fireEvent.click(within(modal).getByRole('button', { name: 'Tap again to delete' }));
    expect(await screen.findByText('Expense EXP-0039 deleted')).toBeInTheDocument();
    expect(deleted).toEqual([`"${String(bill.version)}"`]);
  });

  it('after a delete it does not ask for the deleted expense again (BUG-003)', async () => {
    me('owner');
    expenses();
    let deleted = false;
    const askedAfter: string[] = [];
    const onRequest = ({ request }: { request: Request }) => {
      if (deleted && request.method === 'GET') askedAfter.push(new URL(request.url).pathname);
    };
    server.events.on('request:start', onRequest);
    server.use(
      http.delete(`${API}/expenses/:code`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    try {
      await openPage('/expenses?expense=EXP-0039');
      const modal = await screen.findByRole('dialog', { name: 'Expense EXP-0039' });
      fireEvent.click(await within(modal).findByRole('button', { name: 'Delete' }));
      fireEvent.click(within(modal).getByRole('button', { name: 'Tap again to delete' }));
      expect(await screen.findByText('Expense EXP-0039 deleted')).toBeInTheDocument();
      await waitFor(() => {
        expect(askedAfter).toContain('/api/admin/v1/expenses/overview');
      });
      expect(askedAfter).not.toContain('/api/admin/v1/expenses/EXP-0039');
    } finally {
      server.events.removeListener('request:start', onRequest);
    }
  });

  it('attaches a bill photo, refuses a non-image and sends the file id', async () => {
    me('owner');
    expenses();
    const sent: CreateExpenseRequest[] = [];
    server.use(
      http.post(`${API}/expense-photos`, () =>
        HttpResponse.json(expensesFixtures.photoUploadResponse, { status: 201 }),
      ),
      http.post(`${API}/expenses`, async ({ request }) => {
        sent.push(CreateExpenseRequest.parse(await request.json()));
        return HttpResponse.json(expensesFixtures.createBillResponse, { status: 201 });
      }),
    );
    await openPage('/expenses?expense=new');
    const modal = await screen.findByRole('dialog', { name: 'Add expense' });
    const input = within(modal).getByLabelText('Bill photo (optional)');
    fireEvent.change(input, {
      target: { files: [new File(['%PDF'], 'bill.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByText('Pick a photo (JPG or PNG)')).toBeInTheDocument();
    fireEvent.change(input, {
      target: { files: [new File(['jpg'], 'bill.jpg', { type: 'image/jpeg' })] },
    });
    expect(await within(modal).findByText('Bill photo attached')).toBeInTheDocument();
    expect(within(modal).getByText('bill.jpg')).toBeInTheDocument();
    fireEvent.change(field(modal, 'Paid to / what for'), { target: { value: 'Vashi APMC' } });
    fireEvent.change(field(modal, 'Amount'), { target: { value: '4500' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save expense · ₹4,500' }));
    await waitFor(() => {
      expect(sent[0]?.photoFileId).toBe(expensesFixtures.photoUploadResponse.fileId);
    });
  });

  it('has no Delete for the Manager', async () => {
    me('manager');
    expenses();
    await openPage('/expenses?expense=EXP-0039');
    const modal = await screen.findByRole('dialog', { name: 'Expense EXP-0039' });
    await waitFor(() => {
      expect(field(modal, 'Paid to / what for')).toHaveValue('Shree Dairy · 15-day credit');
    });
    expect(within(modal).queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});

describe('review fixes (milestone 7b review)', () => {
  it('a save that finishes late never closes a form opened since', async () => {
    me('owner');
    expenses();
    server.use(
      http.patch(`${API}/expenses/:code`, async () => {
        await delay(300);
        return HttpResponse.json(expensesFixtures.createBillResponse);
      }),
    );
    const { router } = await openPage('/expenses?expense=EXP-0039');
    const modal = await screen.findByRole('dialog', { name: 'Expense EXP-0039' });
    await waitFor(() => {
      expect(field(modal, 'Paid to / what for')).toHaveValue('Shree Dairy · 15-day credit');
    });
    fireEvent.change(field(modal, 'Note (optional)'), { target: { value: 'half' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save changes' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await router.navigate('/expenses?expense=EXP-0040');
    expect(await screen.findByRole('dialog', { name: 'Expense EXP-0040' })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 500));
    expect(screen.getByRole('dialog', { name: 'Expense EXP-0040' })).toBeInTheDocument();
    expect(router.state.location.search).toContain('expense=EXP-0040');
  });

  it('after a 412 in pay mode it still pays today', async () => {
    me('owner');
    expenses();
    const sent: MarkExpensePaidRequest[] = [];
    server.use(
      http.post(`${API}/expenses/:code/mark-paid`, async ({ request }) => {
        sent.push(MarkExpensePaidRequest.parse(await request.json()));
        if (sent.length === 1) {
          return HttpResponse.json(
            {
              error: {
                code: 'PRECONDITION_FAILED',
                message: 'Updated elsewhere. Showing the latest.',
                requestId: 'r',
                details: { current: { ...bill, note: 'call first', version: bill.version + 1 } },
              },
            },
            { status: 412 },
          );
        }
        return HttpResponse.json(expensesFixtures.markPaidResponse);
      }),
    );
    await openPage('/expenses?pay=EXP-0039');
    const modal = await screen.findByRole('dialog', { name: 'Pay bill · EXP-0039' });
    fireEvent.click(await within(modal).findByRole('button', { name: 'Mark paid · ₹9,800' }));
    expect(await screen.findByText('Updated elsewhere. Showing the latest.')).toBeInTheDocument();
    const again = await within(modal).findByRole('button', { name: 'Mark paid · ₹9,800' });
    expect(within(modal).getByLabelText('Paid on')).toHaveValue('2026-11-17');
    fireEvent.click(again);
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });
    expect(sent[1]?.paidOn).toBe('2026-11-17');
  });

  it('pay mode switched back to "Bill to pay later" edits the bill instead', async () => {
    me('owner');
    expenses();
    const paid: string[] = [];
    const patched: UpdateExpenseRequest[] = [];
    server.use(
      http.post(`${API}/expenses/:code/mark-paid`, () => {
        paid.push('x');
        return HttpResponse.json(expensesFixtures.markPaidResponse);
      }),
      http.patch(`${API}/expenses/:code`, async ({ request }) => {
        patched.push(UpdateExpenseRequest.parse(await request.json()));
        return HttpResponse.json(expensesFixtures.createBillResponse);
      }),
    );
    await openPage('/expenses?pay=EXP-0039');
    const modal = await screen.findByRole('dialog', { name: 'Pay bill · EXP-0039' });
    await within(modal).findByRole('button', { name: 'Mark paid · ₹9,800' });
    fireEvent.click(within(modal).getByRole('radio', { name: 'Bill to pay later' }));
    expect(within(modal).getByLabelText('Bill date')).toHaveValue('2026-11-07');
    fireEvent.change(field(modal, 'Note (optional)'), { target: { value: 'next week' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Expense EXP-0039 updated')).toBeInTheDocument();
    expect(paid).toHaveLength(0);
    expect(patched).toEqual([{ note: 'next week' }]);
  });

  it('says the categories could not load instead of a skeleton forever', async () => {
    me('owner');
    expenses();
    server.use(
      http.get(`${API}/expense-categories`, () =>
        HttpResponse.json(
          { error: { code: 'BAD', message: 'x', requestId: 'r' } },
          { status: 400 },
        ),
      ),
    );
    await openPage('/expenses?expense=new');
    const modal = await screen.findByRole('dialog', { name: 'Add expense' });
    expect(await within(modal).findByText("Couldn't load this.")).toBeInTheDocument();
  });

  it('keeps Save disabled while a photo is still being resized', async () => {
    me('owner');
    expenses();
    let release: () => void = () => undefined;
    resizeGate.wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(`${API}/expense-photos`, () =>
        HttpResponse.json(expensesFixtures.photoUploadResponse, { status: 201 }),
      ),
    );
    await openPage('/expenses?expense=new');
    const modal = await screen.findByRole('dialog', { name: 'Add expense' });
    await within(modal).findByRole('radio', { name: 'Mandi & suppliers' });
    fireEvent.change(field(modal, 'Paid to / what for'), { target: { value: 'Vashi APMC' } });
    fireEvent.change(field(modal, 'Amount'), { target: { value: '4500' } });
    fireEvent.change(within(modal).getByLabelText('Bill photo (optional)'), {
      target: { files: [new File(['jpg'], 'bill.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => {
      expect(within(modal).getByRole('button', { name: 'Save expense · ₹4,500' })).toBeDisabled();
    });
    release();
    resizeGate.wait = Promise.resolve();
    expect(await within(modal).findByText('Bill photo attached')).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: 'Save expense · ₹4,500' })).toBeEnabled();
  });
});
