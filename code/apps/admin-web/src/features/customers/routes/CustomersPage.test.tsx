import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ReceiveUdhaarRequest } from '@vp/admin-contracts';
import { authFixtures, customersFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';
const F = customersFixtures;

const asked: URLSearchParams[] = [];
beforeEach(() => {
  asked.length = 0;
  server.use(
    http.get('/api/admin/v1/auth/me', () => HttpResponse.json(authFixtures.managerMe)),
    http.get(`${API}/customers`, ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      return HttpResponse.json(F.list);
    }),
  );
});

const drawer = () => screen.findByRole('dialog', { name: 'Meena Joshi' });

describe('Customers — directory (03 C.9)', () => {
  it('lists customers with the summary chips and outstanding udhaar', async () => {
    renderApp('/customers');
    const table = await screen.findByRole('table', { name: 'Customers' });
    const meena = within(table).getByRole('row', { name: /Meena Joshi/ });
    expect(meena).toHaveTextContent('+91 98200 11111');
    expect(meena).toHaveTextContent('400703');
    expect(meena).toHaveTextContent('Udhaar');
    expect(meena).toHaveTextContent('₹5,400');
    expect(meena).toHaveTextContent('₹1,200');
    expect(within(table).getByRole('row', { name: /\+91 98765 00001/ })).toHaveTextContent('—');
    expect(screen.getByRole('radio', { name: 'All 2' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Udhaar 1' })).toBeInTheDocument();
    expect(screen.getByText('Udhaar outstanding ₹1,200')).toBeInTheDocument();
  });

  it('filters by udhaar and searches on the server', async () => {
    renderApp('/customers');
    await screen.findByRole('table', { name: 'Customers' });
    fireEvent.click(screen.getByRole('radio', { name: 'Udhaar 1' }));
    await waitFor(() => {
      expect(asked.at(-1)?.get('filter')).toBe('udhaar');
    });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Name or mobile' }), {
      target: { value: '98200' },
    });
    await waitFor(() => {
      expect(asked.at(-1)?.get('q')).toBe('98200');
    });
  });

  it('empty: none yet, or none matching', async () => {
    server.use(
      http.get(`${API}/customers`, () =>
        HttpResponse.json({
          ...F.list,
          items: [],
          summary: { allCount: 0, udhaarCount: 0, udhaarOutstandingPaise: 0 },
        }),
      ),
    );
    renderApp('/customers');
    expect(
      await screen.findByText(
        'Customers appear here when the counter adds a mobile number to a bill.',
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Name or mobile' }), {
      target: { value: 'zz' },
    });
    expect(await screen.findByText('No customers match.')).toBeInTheDocument();
  });
});

describe('Customers — drawer (03 C.9)', () => {
  it('opens from the row with stats, the udhaar ledger and bill history', async () => {
    const { router } = renderApp('/customers');
    fireEvent.click(
      within(await screen.findByRole('table', { name: 'Customers' })).getByRole('link', {
        name: /Meena Joshi/,
      }),
    );
    const d = await drawer();
    expect(router.state.location.search).toBe('?customer=12');
    expect(d).toHaveTextContent('+91 98200 11111 · 400703');
    expect(d).toHaveTextContent('Counter visits9');
    expect(await within(d).findByText('Limit ₹2,000')).toBeInTheDocument();
    const ledger = await within(d).findByRole('table', { name: 'Udhaar ledger' });
    expect(within(ledger).getByText('Opening balance')).toBeInTheDocument();
    expect(within(ledger).getByText('+₹1,700')).toBeInTheDocument();
    expect(within(ledger).getByText('−₹500')).toBeInTheDocument();
    const bill = await within(d).findByRole('link', { name: /Counter bill VP-C-2627-000213/ });
    expect(bill).toHaveAttribute('href', '/invoices?bill=VP-C-2627-000213');
  });

  it('receives a payment: a quick amount, the capped total, a keyed request', async () => {
    const seen: { body: ReceiveUdhaarRequest; key: string | null }[] = [];
    server.use(
      http.post(`${API}/customers/12/udhaar-receipts`, async ({ request }) => {
        seen.push({
          body: ReceiveUdhaarRequest.parse(await request.json()),
          key: request.headers.get('Idempotency-Key'),
        });
        return HttpResponse.json(F.udhaarResponse, { status: 201 });
      }),
    );
    renderApp('/customers?customer=12');
    const d = await drawer();
    fireEvent.click(await within(d).findByRole('button', { name: 'Receive payment' }));
    fireEvent.change(within(d).getByRole('textbox', { name: 'Amount received' }), {
      target: { value: '1500' },
    });
    expect(within(d).getByRole('button', { name: 'Confirm payment · ₹1,200' })).toBeInTheDocument();
    fireEvent.click(within(d).getByRole('button', { name: '₹500' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Confirm payment · ₹500' }));
    expect(await screen.findByText('₹500 received · receipt VP-P-2627-000001')).toBeInTheDocument();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.body).toEqual({ amountPaise: 50_000 });
    expect(seen[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('asks for an amount before sending anything', async () => {
    let posted = 0;
    server.use(
      http.post(`${API}/customers/12/udhaar-receipts`, () => {
        posted += 1;
        return HttpResponse.json(F.udhaarResponse, { status: 201 });
      }),
    );
    renderApp('/customers?customer=12');
    const d = await drawer();
    fireEvent.click(await within(d).findByRole('button', { name: 'Receive payment' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Confirm payment' }));
    expect(await screen.findByText('Enter an amount')).toBeInTheDocument();
    expect(posted).toBe(0);
  });

  it('"Full" fills the due', async () => {
    renderApp('/customers?customer=12');
    const d = await drawer();
    fireEvent.click(await within(d).findByRole('button', { name: 'Receive payment' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Full' }));
    expect(within(d).getByRole('button', { name: 'Confirm payment · ₹1,200' })).toBeInTheDocument();
  });

  it('nothing due, or no permission: no Receive payment', async () => {
    server.use(
      http.get(`${API}/customers/:id/ledger`, () =>
        HttpResponse.json({ ...F.ledger, duePaise: 0 }),
      ),
    );
    renderApp('/customers?customer=12');
    const d = await drawer();
    expect(await within(d).findByText('Nothing due')).toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: 'Receive payment' })).not.toBeInTheDocument();
  });

  it('hides Receive payment without customers:receive_payment', async () => {
    server.use(
      http.get('/api/admin/v1/auth/me', () =>
        HttpResponse.json({
          ...authFixtures.managerMe,
          permissions: authFixtures.managerMe.permissions.filter(
            (p) => p !== 'customers:receive_payment',
          ),
        }),
      ),
    );
    renderApp('/customers?customer=12');
    const d = await drawer();
    await within(d).findByRole('table', { name: 'Udhaar ledger' });
    expect(within(d).queryByRole('button', { name: 'Receive payment' })).not.toBeInTheDocument();
  });
});
