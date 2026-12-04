import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { sessionEvents } from '@/shared/api';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const LABELS = [
  'Dashboard',
  'Prices & stock',
  'Products',
  'Stock & wastage',
  'Customers',
  'Invoices',
  'Payments & day close',
  'Reports',
  'Employees & salary',
  'Expenses & advances',
  'Cashiers & POS',
  'Staff & roles',
  'Settings',
];

const signedInAs = (me: typeof authFixtures.ownerMe | typeof authFixtures.managerMe) => {
  server.use(http.get('/api/admin/v1/auth/me', () => HttpResponse.json(me)));
};

const openShell = async (path = '/stock') => {
  const view = renderApp(path);
  await screen.findByRole('navigation', { name: 'Main' });
  return view;
};

describe('AppShell (03 B.6)', () => {
  it('lists the 13 nav items in order', async () => {
    signedInAs(authFixtures.ownerMe);
    await openShell();
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(LABELS);
  });

  it('marks the current page and moves the indicator to it', async () => {
    signedInAs(authFixtures.ownerMe);
    await openShell('/stock?tab=wastage');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Stock & wastage' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      within(nav)
        .getAllByRole('link')
        .filter((l) => l.hasAttribute('aria-current')),
    ).toHaveLength(1);
    expect(screen.getByTestId('nav-indicator').style.transform).toBe('translateY(138px)');
  });

  it('titles the page and the document', async () => {
    signedInAs(authFixtures.ownerMe);
    await openShell();
    expect(screen.getByRole('heading', { level: 1, name: 'Stock & wastage' })).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('Stock & wastage · Veggie Point Admin');
    });
  });

  it('shows search as a disabled placeholder', async () => {
    signedInAs(authFixtures.ownerMe);
    await openShell();
    const pill = screen.getByTitle('Search comes in a later version');
    expect(pill).toHaveAttribute('aria-disabled', 'true');
    expect(pill).toHaveAttribute('tabindex', '-1');
    expect(pill).toHaveTextContent('Search bills, products, customers');
    expect(pill).toHaveTextContent('Ctrl K');
  });

  it('links the logo to the Dashboard', async () => {
    signedInAs(authFixtures.ownerMe);
    await openShell();
    expect(screen.getByRole('link', { name: 'Veggie Point — Dashboard' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });

  it.each([
    [authFixtures.ownerMe, 'Anil Shah', 'Owner'],
    [authFixtures.managerMe, 'Sunita Rao', 'Manager'],
  ])('shows the signed-in user and role', async (me, name, role) => {
    signedInAs(me);
    await openShell();
    const button = screen.getByRole('button', { name: new RegExp(name) });
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(button).toHaveTextContent(role);
  });

  it('navigates and retitles on a nav click', async () => {
    signedInAs(authFixtures.ownerMe);
    const { router } = await openShell();
    fireEvent.click(screen.getByRole('link', { name: 'Products' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Products' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/products');
  });
});

describe('user menu', () => {
  const openMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: /Anil Shah/ }));
    return screen.getByRole('menu');
  };

  it('opens with focus on Sign out and closes on Escape', async () => {
    signedInAs(authFixtures.ownerMe);
    await openShell();
    const menu = openMenu();
    const item = within(menu).getByRole('menuitem', { name: 'Sign out' });
    expect(item).toHaveFocus();
    fireEvent.keyDown(item, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Anil Shah/ })).toHaveFocus();
  });

  it('closes on an outside click', async () => {
    signedInAs(authFixtures.ownerMe);
    await openShell();
    openMenu();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('signs out to /login with a notice', async () => {
    let loggedOut = false;
    server.use(
      http.post('/api/admin/v1/auth/logout', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    signedInAs(authFixtures.ownerMe);
    const emitted = vi.spyOn(sessionEvents, 'emit');
    const { router, client } = await openShell();
    // After sign-out the server has no session.
    server.use(
      http.get('/api/admin/v1/auth/me', () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
    );
    fireEvent.click(within(openMenu()).getByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('status')).toHaveTextContent('You signed out.');
    expect(loggedOut).toBe(true);
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?notice=signed-out');
    expect(client.getQueryData(['auth', 'me'])).toBeUndefined();
    expect(emitted).toHaveBeenCalledWith('signedOut');
    emitted.mockRestore();
  });

  it('still signs out when the menu closes while the request is pending', async () => {
    server.use(
      http.post('/api/admin/v1/auth/logout', async () => {
        await new Promise((r) => setTimeout(r, 100));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    signedInAs(authFixtures.ownerMe);
    const { router } = await openShell();
    server.use(
      http.get('/api/admin/v1/auth/me', () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
    );
    fireEvent.click(within(openMenu()).getByRole('menuitem', { name: 'Sign out' }));
    fireEvent.mouseDown(document.body);
    expect(await screen.findByText('You signed out.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('stays signed in when sign-out cannot reach the server', async () => {
    server.use(http.post('/api/admin/v1/auth/logout', () => HttpResponse.error()));
    signedInAs(authFixtures.ownerMe);
    const { router } = await openShell();
    fireEvent.click(within(openMenu()).getByRole('menuitem', { name: 'Sign out' }));
    expect(
      await screen.findByText('No connection. Check the internet and try again.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/stock');
  });
});
