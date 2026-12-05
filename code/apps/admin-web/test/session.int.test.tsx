import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { ApiError, sessionEvents } from '@/shared/api';

import { server } from './msw-server';
import { renderApp, setReducedMotion } from './render';

const ME = '/api/admin/v1/auth/me';

/** 03 E.6.3 #1: deep link while signed out → sign in → back to the same place → session ends. */
describe('session journey', () => {
  it('returns to the deep link after sign-in and handles a later session end', async () => {
    setReducedMotion(true);
    const { router, client } = renderApp('/products?filter=out_of_stock');

    expect(
      await screen.findByRole('heading', { name: 'Sign in to the back office' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?returnTo=%2Fproducts%3Ffilter%3Dout_of_stock');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98200 12345' } });
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Products' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/products');
    expect(router.state.location.search).toBe('?filter=out_of_stock');

    // The server ends the session; the next API call on the page gets 401.
    server.use(
      http.get(ME, () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
    );
    await act(async () => {
      await client
        .query({
          queryKey: ['products', 'list'],
          queryFn: () =>
            Promise.reject(
              new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' }),
            ),
          retry: false,
        })
        .catch(() => undefined);
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(router.state.location.search).toBe(
      '?returnTo=%2Fproducts%3Ffilter%3Dout_of_stock&notice=session-ended',
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your session ended. Sign in again.',
    );
    expect(client.getQueryData(['products', 'list'])).toBeUndefined();
    setReducedMotion(false);
  });

  it('clears every cached query when the me refetch gets 401', async () => {
    server.use(http.get(ME, () => HttpResponse.json(authFixtures.ownerMe)));
    const { router, client } = renderApp('/products');
    await screen.findByRole('heading', { level: 1, name: 'Products' });
    client.setQueryData(['products', 'list'], ['Tomato']);
    server.use(
      http.get(ME, () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
    );
    // A 403 elsewhere makes the app refetch me (permissions may have changed); the session is gone.
    await act(async () => {
      await client
        .query({
          queryKey: ['settings'],
          queryFn: () =>
            Promise.reject(
              new ApiError({ status: 403, code: 'FORBIDDEN', message: 'x', requestId: 'r' }),
            ),
          retry: false,
        })
        .catch(() => undefined);
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(router.state.location.search).toBe('?returnTo=%2Fproducts&notice=session-ended');
    expect(client.getQueryData(['products', 'list'])).toBeUndefined();
  });

  it('toasts a 403 and refetches permissions', async () => {
    let meCalls = 0;
    server.use(
      http.get(ME, () => {
        meCalls += 1;
        return HttpResponse.json(authFixtures.managerMe);
      }),
    );
    const { client } = renderApp('/dashboard');
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    await act(async () => {
      await client
        .query({
          queryKey: ['settings'],
          queryFn: () =>
            Promise.reject(
              new ApiError({ status: 403, code: 'FORBIDDEN', message: 'x', requestId: 'r' }),
            ),
          retry: false,
        })
        .catch(() => undefined);
    });
    expect(await screen.findByText("You don't have access to this.")).toBeInTheDocument();
    await waitFor(() => {
      expect(meCalls).toBe(2);
    });
  });

  it('keeps the return path when a second session-end signal arrives on /login', async () => {
    server.use(http.get(ME, () => HttpResponse.json(authFixtures.ownerMe)));
    const { router, client } = renderApp('/products?filter=out_of_stock');
    await screen.findByRole('heading', { level: 1, name: 'Products' });
    act(() => {
      sessionEvents.emit('unauthenticated');
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    // A late refetch fills `me` again and its 401 signals once more while already on /login.
    client.setQueryData(['auth', 'me'], authFixtures.ownerMe);
    act(() => {
      sessionEvents.emit('unauthenticated');
    });
    await act(() => Promise.resolve());
    expect(router.state.location.search).toBe(
      '?returnTo=%2Fproducts%3Ffilter%3Dout_of_stock&notice=session-ended',
    );
  });
});
