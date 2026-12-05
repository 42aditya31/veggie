import { screen, waitFor } from '@testing-library/react';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { parseEnv } from '@/config/env';

import { server } from './msw-server';
import { renderApp } from './render';

const signedInAs = (me: typeof authFixtures.ownerMe | typeof authFixtures.managerMe) => {
  server.use(http.get('/api/admin/v1/auth/me', () => HttpResponse.json(me)));
};

describe('admin-web routes (03 B.5)', () => {
  it('opens the Dashboard from /', async () => {
    signedInAs(authFixtures.ownerMe);
    const { router } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/dashboard');
  });

  it.each([
    ['/reports/daily-sales', 'Reports'],
    ['/reports/payment-modes', 'Reports'],
    ['/reports/wastage', 'Reports'],
    ['/terminals', 'Cashiers & POS'],
    ['/settings', 'Settings'],
  ])('titles %s as %s', async (path, title) => {
    signedInAs(authFixtures.ownerMe);
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  it('shows not-found inside the shell for unknown paths', async () => {
    signedInAs(authFixtures.ownerMe);
    renderApp('/no-such-page');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the start page' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('shows a splash while the session loads', async () => {
    server.use(
      http.get('/api/admin/v1/auth/me', async () => {
        await new Promise((r) => setTimeout(r, 100));
        return HttpResponse.json(authFixtures.ownerMe);
      }),
    );
    renderApp('/dashboard');
    expect(await screen.findByRole('status', { name: 'Loading' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument();
    });
  });
});

describe('admin-web environment', () => {
  it('applies defaults', () => {
    expect(parseEnv({})).toEqual({
      VITE_API_BASE: '/api/admin/v1',
      VITE_GLITCHTIP_DSN: '',
      VITE_RELEASE: 'admin-web@dev',
      VITE_API_MOCKS: false,
    });
  });

  it('rejects invalid values with a readable message', () => {
    expect(() => parseEnv({ VITE_API_BASE: '/api/pos/v1', VITE_API_MOCKS: 'yes' })).toThrow(
      /VITE_API_BASE[\s\S]*VITE_API_MOCKS/,
    );
  });
});
