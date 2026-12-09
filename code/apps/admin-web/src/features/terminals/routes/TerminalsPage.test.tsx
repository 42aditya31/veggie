import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  AssignCashierRequest,
  CreateCashierRequest,
  CreateTerminalRequest,
  UpdateTerminalRequest,
} from '@vp/admin-contracts';
import {
  authFixtures,
  billsFixtures,
  employeesFixtures,
  posAdminFixtures,
} from '@vp/admin-contracts/fixtures';
import { businessDate } from '@vp/domain';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';
const F = posAdminFixtures;
const failure = (status: number, code: string, message: string) =>
  HttpResponse.json({ error: { code, message, requestId: 'req-x' } }, { status });

beforeEach(() => {
  server.use(
    http.get('/api/admin/v1/auth/me', () => HttpResponse.json(authFixtures.managerMe)),
    http.get(`${API}/employees`, () => HttpResponse.json(employeesFixtures.list)),
  );
});

const card = async (name: string) =>
  screen.findByRole('article', { name: new RegExp(`^${name} `) });

describe('Cashiers & POS — Live terminals (03 C.15)', () => {
  it('shows the KPI cards and a card per counter, as the Manager too', async () => {
    renderApp('/terminals');
    expect(await screen.findByText('1 of 2')).toBeInTheDocument();
    expect(screen.getByText('1 billing now')).toBeInTheDocument();
    // Once in "Counter sales today", once on Counter 1's "Sales" tile.
    expect(screen.getAllByText('₹12,540')).toHaveLength(2);
    expect(screen.getByText('₹40 refunded to customers')).toBeInTheDocument();
    const one = await card('Counter 1');
    expect(within(one).getByText('Billing')).toBeInTheDocument();
    expect(within(one).getByText('Pooja Sharma')).toBeInTheDocument();
    expect(within(one).getByText(/^CSH-001 · since /)).toBeInTheDocument();
    expect(within(one).getByText('₹12,540')).toBeInTheDocument();
    const three = await card('Counter 3');
    expect(within(three).getByText('Offline')).toBeInTheDocument();
    expect(within(three).getByText('No cashier signed in')).toBeInTheDocument();
    expect(within(three).getByText('Not paired yet · No device paired')).toBeInTheDocument();
    expect(within(three).getByRole('button', { name: 'Pair device' })).toBeInTheDocument();
    expect(within(one).getByRole('button', { name: 'Unpair' })).toBeInTheDocument();
  });

  it('adds a terminal with the next name prefilled', async () => {
    const bodies: CreateTerminalRequest[] = [];
    server.use(
      http.post(`${API}/terminals`, async ({ request }) => {
        bodies.push(CreateTerminalRequest.parse(await request.json()));
        return HttpResponse.json(F.terminal, { status: 201 });
      }),
    );
    renderApp('/terminals');
    fireEvent.click(await screen.findByRole('button', { name: 'Add terminal' }));
    const modal = await screen.findByRole('dialog', { name: 'Add POS terminal' });
    expect(within(modal).getByRole('textbox', { name: 'Counter name' })).toHaveValue('Counter 3');
    fireEvent.click(within(modal).getByRole('button', { name: 'Add terminal' }));
    expect(await screen.findByText('Counter 3 added · POS-03')).toBeInTheDocument();
    expect(bodies).toEqual([{ name: 'Counter 3' }]);
  });

  it('shows a duplicate counter name on the field', async () => {
    server.use(
      http.post(`${API}/terminals`, () =>
        failure(409, 'DUPLICATE_TERMINAL_NAME', 'A counter with this name already exists.'),
      ),
    );
    renderApp('/terminals');
    fireEvent.click(await screen.findByRole('button', { name: 'Add terminal' }));
    const modal = await screen.findByRole('dialog', { name: 'Add POS terminal' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Add terminal' }));
    expect(
      await within(modal).findByText('A counter with this name already exists.'),
    ).toBeInTheDocument();
    fireEvent.change(within(modal).getByRole('textbox', { name: 'Counter name' }), {
      target: { value: '  ' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Add terminal' }));
    expect(within(modal).getByText('Name the counter.')).toBeInTheDocument();
  });

  it('locks after a confirmation and toasts the server result', async () => {
    let locked = 0;
    server.use(
      http.post(`${API}/terminals/POS-01/lock`, () => {
        locked += 1;
        return HttpResponse.json({ ...F.terminals.items[0], locked: true, status: 'locked' });
      }),
    );
    renderApp('/terminals');
    fireEvent.click(within(await card('Counter 1')).getByRole('button', { name: 'Lock' }));
    const confirm = await screen.findByRole('dialog', { name: 'Lock Counter 1?' });
    expect(confirm).toHaveTextContent(
      'Pooja is signed out now and nobody can sign in on this counter until you unlock it.',
    );
    expect(locked).toBe(0);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Lock' }));
    expect(await screen.findByText('Counter 1 locked · cashier signed out')).toBeInTheDocument();
    expect(locked).toBe(1);
  });

  it('signs a cashier out after a confirmation', async () => {
    renderApp('/terminals');
    fireEvent.click(within(await card('Counter 1')).getByRole('button', { name: 'Sign out' }));
    const confirm = await screen.findByRole('dialog', { name: 'Sign Pooja out of Counter 1?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Pooja signed out of Counter 1')).toBeInTheDocument();
  });

  it('assigns a free counter at once, and confirms when it ends a session', async () => {
    const bodies: { code: string; body: AssignCashierRequest }[] = [];
    server.use(
      http.put(`${API}/terminals/:code/assigned-cashier`, async ({ request, params }) => {
        bodies.push({
          code: String(params.code),
          body: AssignCashierRequest.parse(await request.json()),
        });
        return HttpResponse.json(F.terminal);
      }),
    );
    renderApp('/terminals');
    fireEvent.change(
      within(await card('Counter 3')).getByRole('combobox', { name: 'Assigned cashier' }),
      { target: { value: 'CSH-005' } },
    );
    expect(await screen.findByText('Ravi assigned to Counter 3')).toBeInTheDocument();
    fireEvent.change(
      within(await card('Counter 1')).getByRole('combobox', { name: 'Assigned cashier' }),
      { target: { value: 'CSH-005' } },
    );
    const confirm = await screen.findByRole('dialog', { name: 'Assign Ravi to Counter 1?' });
    expect(confirm).toHaveTextContent('Pooja is signed out of Counter 1.');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Assign' }));
    await waitFor(() => {
      expect(bodies).toEqual([
        { code: 'POS-03', body: { cashierCode: 'CSH-005' } },
        { code: 'POS-01', body: { cashierCode: 'CSH-005' } },
      ]);
    });
  });

  it('edits the paper width with If-Match and shows the latest after a 412', async () => {
    const seen: { body: UpdateTerminalRequest; ifMatch: string | null }[] = [];
    server.use(
      http.patch(`${API}/terminals/POS-01`, async ({ request }) => {
        seen.push({
          body: UpdateTerminalRequest.parse(await request.json()),
          ifMatch: request.headers.get('If-Match'),
        });
        return seen.length === 1
          ? HttpResponse.json(F.terminalStale412, { status: 412 })
          : HttpResponse.json(F.terminals.items[0]);
      }),
    );
    renderApp('/terminals');
    fireEvent.click(
      within(await card('Counter 1')).getByRole('button', { name: 'Edit Counter 1' }),
    );
    const modal = await screen.findByRole('dialog', { name: 'Edit Counter 1' });
    fireEvent.click(within(modal).getByRole('radio', { name: '58 mm' }));
    fireEvent.click(within(modal).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Updated elsewhere. Showing the latest.')).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('radio', { name: '58 mm' }));
    fireEvent.click(within(modal).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Counter 1 updated')).toBeInTheDocument();
    expect(seen).toEqual([
      { body: { printerWidthMm: 58 }, ifMatch: '"1764655200000"' },
      { body: { printerWidthMm: 58 }, ifMatch: '"1764655200000"' },
    ]);
  });

  it('shows a pairing code once, for an unpaired counter', async () => {
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    server.use(
      http.post(`${API}/terminals/POS-03/pairing-codes`, () =>
        HttpResponse.json({ ...F.pairingCodeResponse, expiresAt }, { status: 201 }),
      ),
    );
    renderApp('/terminals');
    fireEvent.click(within(await card('Counter 3')).getByRole('button', { name: 'Pair device' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pair a device to Counter 3' });
    expect(await within(dialog).findByText('K7QM-3XTP')).toBeInTheDocument();
    expect(
      within(dialog).getByText('2. Type this code on the pairing screen.'),
    ).toBeInTheDocument();
  });

  it('unpairs after a confirmation', async () => {
    renderApp('/terminals');
    fireEvent.click(within(await card('Counter 1')).getByRole('button', { name: 'Unpair' }));
    const confirm = await screen.findByRole('dialog', { name: 'Unpair the device on Counter 1?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Unpair' }));
    expect(await screen.findByText('Counter 1 unpaired')).toBeInTheDocument();
  });
});

describe('Cashiers & POS — Cashiers (03 C.15)', () => {
  it('lists cashiers and disables one after a confirmation', async () => {
    renderApp('/terminals?tab=cashiers');
    const table = await screen.findByRole('table', { name: 'Cashiers' });
    const ravi = within(table).getByRole('row', { name: /Ravi Kumar/ });
    expect(within(ravi).getByText('CSH-005 · PIN ••••')).toBeInTheDocument();
    fireEvent.click(within(ravi).getByRole('switch', { name: 'Active Ravi Kumar' }));
    const confirm = await screen.findByRole('dialog', { name: 'Disable Ravi?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disable' }));
    expect(
      await screen.findByText('Ravi disabled · signed out of all counters'),
    ).toBeInTheDocument();
  });

  it('enabling shows the new PIN once (AB-OQ-19)', async () => {
    server.use(
      http.get(`${API}/cashiers`, () =>
        HttpResponse.json({
          ...F.cashiers,
          items: [F.cashiers.items[0], { ...F.createCashierResponse.cashier, active: false }],
        }),
      ),
    );
    renderApp('/terminals?tab=cashiers');
    const table = await screen.findByRole('table', { name: 'Cashiers' });
    fireEvent.click(
      within(within(table).getByRole('row', { name: /Ravi Kumar/ })).getByRole('switch', {
        name: 'Active Ravi Kumar',
      }),
    );
    const pin = await screen.findByRole('alertdialog', { name: 'New PIN for Ravi' });
    expect(within(pin).getByText('6031')).toBeInTheDocument();
    expect(screen.getByText('Ravi enabled')).toBeInTheDocument();
  });

  it('resets a PIN after a confirmation and shows it once', async () => {
    renderApp('/terminals?tab=cashiers');
    const table = await screen.findByRole('table', { name: 'Cashiers' });
    fireEvent.click(
      within(within(table).getByRole('row', { name: /Pooja Sharma/ })).getByRole('button', {
        name: 'Reset PIN',
      }),
    );
    const confirm = await screen.findByRole('dialog', { name: "Reset Pooja's PIN?" });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Reset PIN' }));
    const pin = await screen.findByRole('alertdialog', { name: 'New PIN for Pooja' });
    expect(within(pin).getByText('4827')).toBeInTheDocument();
    fireEvent.click(within(pin).getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('4827')).not.toBeInTheDocument();
  });

  it('creates a cashier: checks first, then the PIN once', async () => {
    const bodies: CreateCashierRequest[] = [];
    server.use(
      http.post(`${API}/cashiers`, async ({ request }) => {
        bodies.push(CreateCashierRequest.parse(await request.json()));
        return bodies.length === 1
          ? HttpResponse.json(F.duplicateCashierPin409, { status: 409 })
          : HttpResponse.json(F.createCashierResponse, { status: 201 });
      }),
    );
    renderApp('/terminals?tab=cashiers');
    fireEvent.click(await screen.findByRole('button', { name: 'Create cashier' }));
    const modal = await screen.findByRole('dialog', { name: 'Create cashier' });
    const pinField = within(modal).getByRole('textbox', { name: '4-digit PIN' });
    expect((pinField as HTMLInputElement).value).toMatch(/^\d{4}$/);
    fireEvent.click(within(modal).getByRole('button', { name: 'Create cashier' }));
    expect(within(modal).getByText('Enter a name or link an employee.')).toBeInTheDocument();
    expect(bodies).toEqual([]);
    fireEvent.change(within(modal).getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Ravi Kumar' },
    });
    fireEvent.change(pinField, { target: { value: '12' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Create cashier' }));
    expect(within(modal).getByText('PIN must be 4 digits.')).toBeInTheDocument();
    fireEvent.change(pinField, { target: { value: '4827' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Create cashier' }));
    expect(
      await within(modal).findByText('Pick a different PIN. Another cashier uses it.'),
    ).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Create cashier' }));
    const pin = await screen.findByRole('alertdialog', { name: 'Cashier CSH-005 created' });
    expect(within(pin).getByText('4827')).toBeInTheDocument();
    expect(bodies[1]).toEqual({
      employeeCode: null,
      name: 'Ravi Kumar',
      pin: '4827',
      role: 'cashier',
      terminalCode: null,
    });
  });
});

describe('Cashiers & POS — Billing history (03 C.15)', () => {
  const asked: URLSearchParams[] = [];
  beforeEach(() => {
    asked.length = 0;
    server.use(
      http.get(`${API}/bills`, ({ request }) => {
        asked.push(new URL(request.url).searchParams);
        return HttpResponse.json(billsFixtures.listWithEdits);
      }),
    );
  });

  it("shows today's bills with the strip and each edit's log line", async () => {
    const today = businessDate(new Date());
    renderApp('/terminals?tab=history');
    const table = await screen.findByRole('table', { name: 'Billing history' });
    expect(within(table).getByText('VP-C-2627-000213')).toBeInTheDocument();
    expect(
      within(table).getByText(
        'Rev 2 · 1:30 PM · Ravi: removed Tomato 500 g · ₹100.50 → ₹60.50 · refund ₹40 Cash · VP-R-2627-000004 · approved by Pooja (CSH-001) · Wrong quantity',
      ),
    ).toBeInTheDocument();
    const strip = screen.getByRole('list', { name: 'Billing history totals' });
    expect(strip).toHaveTextContent('Bills1');
    expect(strip).toHaveTextContent('Edits · refunds1 · ₹40');
    const q = asked.at(-1);
    expect(q?.get('from')).toBe(today);
    expect(q?.get('to')).toBe(today);
    expect(q?.get('include')).toBe('edits');
  });

  it('filters by cashier, counter and status', async () => {
    renderApp('/terminals?tab=history');
    await screen.findByRole('table', { name: 'Billing history' });
    fireEvent.click(await screen.findByRole('radio', { name: 'Pooja · CSH-001' }));
    await waitFor(() => {
      expect(asked.at(-1)?.get('cashier')).toBe('CSH-001');
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Counter 1' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Voided' }));
    await waitFor(() => {
      expect(asked.at(-1)?.get('terminal')).toBe('POS-01');
      expect(asked.at(-1)?.getAll('status')).toEqual(['voided']);
    });
  });

  it('a counter card\'s "Bills" opens its history, and a row opens the invoice', async () => {
    const { router } = renderApp('/terminals');
    fireEvent.click(within(await card('Counter 1')).getByRole('button', { name: 'Bills' }));
    await waitFor(() => {
      expect(asked.at(-1)?.get('terminal')).toBe('POS-01');
    });
    fireEvent.click(await screen.findByRole('link', { name: /VP-C-2627-000213/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/invoices');
      expect(router.state.location.search).toBe('?bill=VP-C-2627-000213');
    });
  });
});
