import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { authFixtures, reportsFixtures } from '@vp/admin-contracts/fixtures';
import { businessDate } from '@vp/domain';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';
const R = reportsFixtures;
const asked: { path: string; q: URLSearchParams }[] = [];

const me = (who: 'owner' | 'manager') => {
  server.use(
    http.get('/api/admin/v1/auth/me', () =>
      HttpResponse.json(who === 'owner' ? authFixtures.ownerMe : authFixtures.managerMe),
    ),
  );
};

beforeEach(() => {
  asked.length = 0;
  me('owner');
  server.use(
    http.get(`${API}/reports/:kind`, ({ request, params }) => {
      asked.push({ path: String(params.kind), q: new URL(request.url).searchParams });
      const body =
        params.kind === 'daily-sales'
          ? R.dailySales
          : params.kind === 'payment-modes'
            ? R.paymentModes
            : R.wastageOwner;
      return HttpResponse.json(body);
    }),
  );
});

describe('Reports hub (03 C.12)', () => {
  it('links the three v1 reports and toasts the rest as the next build', async () => {
    renderApp('/reports');
    expect(await screen.findByRole('link', { name: /Daily sales/ })).toHaveAttribute(
      'href',
      '/reports/daily-sales',
    );
    expect(screen.getByRole('link', { name: /Payment modes/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Wastage/ })).toBeInTheDocument();
    const next = screen.getByRole('button', { name: /Product sales/ });
    expect(next).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(next);
    expect(await screen.findByText('Product sales: next build')).toBeInTheDocument();
  });
});

describe('Daily sales', () => {
  it('asks for the last 7 days, shows KPIs, the chart and the total row', async () => {
    const today = businessDate(new Date());
    renderApp('/reports/daily-sales');
    expect(await screen.findByText('Sales · 7 days')).toBeInTheDocument();
    expect(screen.getByText('▲ 6% vs previous week')).toBeInTheDocument();
    expect(asked.at(-1)?.q.get('to')).toBe(today);
    const chart = screen.getByRole('img', { name: /^Sales by day/ });
    expect(chart).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Daily sales' });
    const total = within(table).getByRole('row', { name: /^Total/ });
    expect(total).toHaveTextContent('117');
    expect(total).toHaveTextContent('₹23,400');
  });

  it('"Today" asks for today only', async () => {
    const today = businessDate(new Date());
    renderApp('/reports/daily-sales');
    await screen.findByText('Sales · 7 days');
    fireEvent.click(screen.getByRole('radio', { name: 'Today' }));
    await waitFor(() => {
      expect(asked.at(-1)?.q.get('from')).toBe(today);
      expect(asked.at(-1)?.q.get('to')).toBe(today);
    });
    expect(await screen.findByText('Sales · today')).toBeInTheDocument();
  });
});

describe('Payment modes', () => {
  it('shows cash and UPI with their shares', async () => {
    renderApp('/reports/payment-modes');
    expect(await screen.findByText('56% of sales')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Payment modes' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(table).toHaveTextContent('45%');
    expect(screen.getByRole('img', { name: /^Cash vs UPI/ })).toBeInTheDocument();
  });
});

describe('Wastage (AB-OQ-12)', () => {
  it('the Owner sees the costs', async () => {
    renderApp('/reports/wastage');
    expect(await screen.findByText('₹105.00')).toBeInTheDocument();
    expect(screen.getByText('3 kg · mostly Spoiled')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Wastage' });
    expect(within(table).getByRole('row', { name: /Tomato/ })).toHaveTextContent('₹90');
    expect(screen.getByRole('img', { name: /^Wastage at cost by day/ })).toBeInTheDocument();
  });

  it('the Manager gets locks where the server left the costs out', async () => {
    me('manager');
    server.use(http.get(`${API}/reports/wastage`, () => HttpResponse.json(R.wastageManager)));
    renderApp('/reports/wastage');
    expect(await screen.findByText('3 kg · mostly Spoiled')).toBeInTheDocument();
    expect(screen.queryByText('₹105.00')).not.toBeInTheDocument();
    expect(screen.queryByText('₹90')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^Wastage at cost by day/ })).not.toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Wastage' });
    expect(within(table).getByRole('row', { name: /Tomato/ })).toHaveTextContent('3 kg');
    // One lock per product cost, plus the period cost and the chart. "Today" is outside the
    // fixture's dates, so that card shows "—", not a lock.
    expect(within(table).getAllByRole('img', { name: 'Hidden' })).toHaveLength(2);
    expect(screen.getAllByRole('img', { name: 'Hidden' })).toHaveLength(4);
  });

  it('an empty period says so', async () => {
    server.use(
      http.get(`${API}/reports/wastage`, () =>
        HttpResponse.json({ ...R.wastageOwner, products: [], topItem: null, topReason: null }),
      ),
    );
    renderApp('/reports/wastage');
    expect(await screen.findByText('No wastage in this period.')).toBeInTheDocument();
  });
});
