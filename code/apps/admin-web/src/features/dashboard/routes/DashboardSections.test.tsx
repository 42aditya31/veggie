import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { authFixtures, dashboardFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';
const F = dashboardFixtures;
const asked: { path: string; range: string | null }[] = [];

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
    http.get(`${API}/dashboard/:part`, ({ request, params }) => {
      const part = String(params.part);
      asked.push({ path: part, range: new URL(request.url).searchParams.get('range') });
      const body =
        part === 'summary'
          ? F.summaryOwner
          : part === 'money-flow'
            ? F.moneyFlow
            : part === 'top-products'
              ? F.topProducts
              : part === 'sales-by-hour'
                ? F.salesByHour
                : F.attentionResponse;
      return HttpResponse.json(body);
    }),
  );
});

const region = (name: string) => screen.findByRole('region', { name });

describe('Dashboard sections (03 C.5)', () => {
  it('greets the owner and shows the KPI cards with their deltas', async () => {
    renderApp('/dashboard');
    expect(await screen.findByRole('heading', { name: /, Anil$/ })).toBeInTheDocument();
    const kpis = await region('Key figures');
    expect(within(kpis).getByText('₹12,400')).toBeInTheDocument();
    expect(within(kpis).getByText('▲ 5% vs yesterday')).toBeInTheDocument();
    expect(within(kpis).getByText('~32% of sales, from your margins')).toBeInTheDocument();
  });

  it('quick actions and strip tiles are links to their pages', async () => {
    renderApp('/dashboard');
    const quick = await screen.findByRole('navigation', { name: 'Quick actions' });
    expect(within(quick).getByRole('link', { name: /Close the day/ })).toHaveAttribute(
      'href',
      '/payments',
    );
    const strip = await screen.findByRole('navigation', { name: 'Today at a glance' });
    expect(within(strip).getByRole('link', { name: /Wastage today/ })).toHaveAttribute(
      'href',
      '/stock?tab=wastage',
    );
    expect(within(strip).getAllByRole('link')).toHaveLength(8);
  });

  it('draws money flow, payment split, where the money went, top products, sales by hour', async () => {
    renderApp('/dashboard');
    const flow = await region('Money in vs money out');
    expect(
      await within(flow).findByRole('img', { name: /Money in vs money out/ }),
    ).toBeInTheDocument();
    expect(flow).toHaveTextContent('Money in₹23,400');
    expect(flow).toHaveTextContent('Left over₹20,400');
    const split = await region('Payment split');
    expect(split).toHaveTextContent('Collected₹12,400');
    expect(split).toHaveTextContent('56%');
    const went = await region('Where the money went');
    expect(within(went).getByText('Tea & snacks')).toBeInTheDocument();
    expect(within(went).getByRole('link', { name: 'All expenses' })).toHaveAttribute(
      'href',
      '/expenses?tab=list',
    );
    const top = await region('Top products today');
    expect(await within(top).findByText('Tomato')).toBeInTheDocument();
    expect(top).toHaveTextContent('32.5 kg');
    const hours = await region('Sales by hour · today');
    expect(await within(hours).findByRole('img', { name: /Sales by hour/ })).toBeInTheDocument();
    expect(hours).toHaveTextContent('7 AM');
    expect(hours).toHaveTextContent('8 PM');
    expect(hours).toHaveTextContent('2.1k');
  });

  it('a range chip refetches the summary and the money flow', async () => {
    renderApp('/dashboard');
    await region('Key figures');
    fireEvent.click(screen.getByRole('radio', { name: 'Last 7 days' }));
    await waitFor(() => {
      expect(asked.some((a) => a.path === 'summary' && a.range === 'last_7_days')).toBe(true);
      expect(asked.some((a) => a.path === 'money-flow' && a.range === 'last_7_days')).toBe(true);
    });
  });

  it("the Manager's hidden figures show as ₹ •••• (‡)", async () => {
    me('manager');
    server.use(http.get(`${API}/dashboard/summary`, () => HttpResponse.json(F.summaryManager)));
    renderApp('/dashboard');
    const kpis = await region('Key figures');
    expect(await within(kpis).findByText('owner only')).toBeInTheDocument();
    const strip = await screen.findByRole('navigation', { name: 'Today at a glance' });
    expect(within(strip).getAllByText('₹ ••••')).toHaveLength(3);
    expect(screen.queryByText('₹22,500')).not.toBeInTheDocument();
  });

  it('a failing card shows its own error; the rest of the page stays', async () => {
    server.use(
      http.get(`${API}/dashboard/top-products`, () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'x', requestId: 'r' } },
          { status: 500 },
        ),
      ),
    );
    renderApp('/dashboard');
    const top = await region('Top products today');
    expect(await within(top).findByText("Couldn't load this.")).toBeInTheDocument();
    expect(await region('Key figures')).toHaveTextContent('₹12,400');
  });
});
