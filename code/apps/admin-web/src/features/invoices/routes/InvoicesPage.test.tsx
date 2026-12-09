import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { authFixtures, billsFixtures } from '@vp/admin-contracts/fixtures';
import type { ReceiptModel } from '@vp/receipt';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';

/** The printer is the browser's: the page hands it a receipt model and a paper width. */
const printed = vi.hoisted(() => ({ jobs: [] as { model: ReceiptModel; paper: string }[] }));
vi.mock('../print/print-receipt', () => ({
  printReceipt: (model: ReceiptModel, paper: string) => {
    printed.jobs.push({ model, paper });
    return Promise.resolve();
  },
}));

const queries: URLSearchParams[] = [];
beforeEach(() => {
  queries.length = 0;
  printed.jobs.length = 0;
  server.use(
    http.get('/api/admin/v1/auth/me', () => HttpResponse.json(authFixtures.managerMe)),
    http.get(`${API}/bills`, ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return HttpResponse.json(billsFixtures.list);
    }),
  );
});

const table = () => screen.findByRole('table', { name: 'Bills' });

describe('Invoices (03 C.10)', () => {
  it('lists the bills and previews the first one', async () => {
    renderApp('/invoices');
    const rows = within(await table())
      .getAllByRole('row')
      .slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('VP-C-2627-000214');
    expect(rows[0]).toHaveTextContent('Counter');
    expect(rows[0]).toHaveTextContent('Meena Joshi');
    expect(rows[0]).toHaveTextContent('UPI + Udhaar');
    expect(rows[0]).toHaveTextContent('₹300');
    expect(rows[1]).toHaveTextContent('Edited');
    const preview = await screen.findByRole('region', { name: 'Receipt preview' });
    expect(await within(preview).findByText('VP-C-2627-000213')).toBeInTheDocument();
    expect(within(preview).getByText(/REVISED BILL · REV 2 · WAS ₹100.50/)).toBeInTheDocument();
    expect(screen.getByText('Thermal preview · 1-bit')).toBeInTheDocument();
  });

  it('a row opens its bill in the URL', async () => {
    const { router } = renderApp('/invoices');
    fireEvent.click(within(await table()).getByRole('link', { name: /VP-C-2627-000214/ }));
    await waitFor(() => {
      expect(router.state.location.search).toBe('?bill=VP-C-2627-000214');
    });
  });

  it('filters by type and search, as the server filters', async () => {
    renderApp('/invoices');
    await table();
    fireEvent.click(screen.getByRole('radio', { name: 'Edited' }));
    await waitFor(() => {
      expect(queries.at(-1)?.getAll('status')).toEqual(['edited']);
    });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Bill number or customer' }), {
      target: { value: 'Meena' },
    });
    await waitFor(() => {
      expect(queries.at(-1)?.get('q')).toBe('Meena');
    });
  });

  it('reprints: recorded first, then printed with DUPLICATE', async () => {
    let recorded = 0;
    server.use(
      http.post(`${API}/bills/VP-C-2627-000213/reprints`, () => {
        recorded += 1;
        return HttpResponse.json({ billNo: 'VP-C-2627-000213', reprintCount: 1 }, { status: 201 });
      }),
    );
    renderApp('/invoices?bill=VP-C-2627-000213&paper=58');
    fireEvent.click(await screen.findByRole('button', { name: 'Reprint' }));
    expect(await screen.findByText('Reprinted · marked DUPLICATE')).toBeInTheDocument();
    expect(recorded).toBe(1);
    expect(printed.jobs).toHaveLength(1);
    expect(printed.jobs[0]?.model.mark).toBe('DUPLICATE');
    expect(printed.jobs[0]?.paper).toBe('58');
  });

  it('hides Reprint without invoices:reprint', async () => {
    server.use(
      http.get('/api/admin/v1/auth/me', () =>
        HttpResponse.json({
          ...authFixtures.managerMe,
          permissions: authFixtures.managerMe.permissions.filter((p) => p !== 'invoices:reprint'),
        }),
      ),
    );
    renderApp('/invoices?bill=VP-C-2627-000213');
    const preview = await screen.findByRole('region', { name: 'Receipt preview' });
    expect(await within(preview).findByText('VP-C-2627-000213')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reprint' })).not.toBeInTheDocument();
  });

  it('says when no bill matches, and when there are none yet', async () => {
    const empty = { ...billsFixtures.list, items: [], nextCursor: null };
    server.use(http.get(`${API}/bills`, () => HttpResponse.json(empty)));
    renderApp('/invoices?type=edited');
    expect(await screen.findByText('No bills for this filter.')).toBeInTheDocument();
    expect(screen.getByText('Pick a bill to preview it.')).toBeInTheDocument();
  });

  it('shows "Not found." for an unknown bill', async () => {
    server.use(
      http.get(`${API}/bills/VP-C-0000-000001`, () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'Not found.', requestId: 'r' } },
          { status: 404 },
        ),
      ),
    );
    renderApp('/invoices?bill=VP-C-0000-000001');
    const preview = await screen.findByRole('region', { name: 'Receipt preview' });
    expect(await within(preview).findByText('Not found.')).toBeInTheDocument();
  });
});
