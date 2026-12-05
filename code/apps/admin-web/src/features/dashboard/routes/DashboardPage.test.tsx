import { screen, within } from '@testing-library/react';
import type { AttentionResponse } from '@vp/admin-contracts';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const API = '*/api/admin/v1';

function attention(body: AttentionResponse) {
  server.use(
    http.get('/api/admin/v1/auth/me', () => HttpResponse.json(authFixtures.ownerMe)),
    http.get(`${API}/dashboard/attention`, () => HttpResponse.json(body)),
  );
}

describe('Dashboard — Needs attention (03 C.5)', () => {
  it('lists the rows as links in the server order with a count', async () => {
    attention({
      items: [
        { kind: 'costs_not_entered', count: 12 },
        { kind: 'stock_mismatches', count: 1, productNames: ['Onion'] },
        { kind: 'day_not_closed', businessDate: '2026-12-05' },
      ],
    });
    renderApp('/dashboard');
    const card = await screen.findByRole('region', { name: 'Needs attention' });
    expect(await within(card).findByText('3 items')).toBeInTheDocument();
    const links = within(card).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/prices',
      '/stock?tab=mismatches',
      '/payments',
    ]);
    expect(links[0]).toHaveTextContent("Today's cost not entered for 12 products");
    expect(links[1]).toHaveTextContent('Onion sold below zero');
  });

  it('says when nothing needs attention', async () => {
    attention({ items: [] });
    renderApp('/dashboard');
    const card = await screen.findByRole('region', { name: 'Needs attention' });
    expect(await within(card).findByText('Nothing needs attention right now.')).toBeInTheDocument();
    expect(within(card).getByText('0 items')).toBeInTheDocument();
  });
});
