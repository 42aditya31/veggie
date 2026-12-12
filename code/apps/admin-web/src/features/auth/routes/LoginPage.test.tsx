import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp, setReducedMotion } from '../../../../test/render';

const LOGIN = '/api/admin/v1/auth/login';

const fill = (mobile: string, pin: string) => {
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: mobile } });
  fireEvent.change(screen.getByLabelText('PIN'), { target: { value: pin } });
};
const submit = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
};
const errorLine = () => screen.getByTestId('login-error');

const bodies: unknown[] = [];
const recordLogin = (respond: () => Response | Promise<Response>) =>
  http.post(LOGIN, async ({ request }) => {
    bodies.push(await request.json());
    return respond();
  });

afterEach(() => {
  bodies.length = 0;
  vi.useRealTimers();
  setReducedMotion(false);
});

describe('/login (03 C.4.1)', () => {
  it('shows the confirmed copy', async () => {
    renderApp('/login');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sign in to the back office' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Owner and manager accounts only.')).toBeInTheDocument();
    expect(screen.getByLabelText('Mobile number')).toHaveAttribute('placeholder', '98200 00000');
    expect(screen.getByLabelText('Mobile number')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('PIN')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByText('Forgot PIN? Ask the owner to reset it.')).toBeInTheDocument();
    expect(document.title).toBe('Sign in · Veggie Point Admin');
  });

  it('validates mobile first, then PIN, and focuses the field', async () => {
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    submit();
    expect(errorLine()).toHaveTextContent('Enter a 10-digit mobile number.');
    expect(screen.getByLabelText('Mobile number')).toHaveFocus();
    fill('98200 12345', '12');
    submit();
    expect(errorLine()).toHaveTextContent('Enter your 6-digit PIN.');
    expect(screen.getByLabelText('PIN')).toHaveFocus();
    expect(bodies).toHaveLength(0);
  });

  it.each(['98200 12345', '+91 98200-12345', '+919820012345'])(
    'sends %s as the last 10 digits',
    async (typed) => {
      server.use(
        recordLogin(() => HttpResponse.json(authFixtures.invalidCredentials, { status: 401 })),
      );
      renderApp('/login');
      await screen.findByLabelText('Mobile number');
      fill(typed, '123456');
      submit();
      await waitFor(() => {
        expect(bodies).toEqual([{ mobile: '9820012345', pin: '123456' }]);
      });
    },
  );

  it('takes no more than 10 digits, so it never sends a different number', async () => {
    server.use(
      recordLogin(() => HttpResponse.json(authFixtures.invalidCredentials, { status: 401 })),
    );
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9909779160000', '123456');
    expect(screen.getByLabelText('Mobile number')).toHaveValue('9909779160');
    submit();
    await waitFor(() => {
      expect(bodies).toEqual([{ mobile: '9909779160', pin: '123456' }]);
    });
  });

  it('on a wrong PIN shows the server message, clears the PIN, keeps the mobile', async () => {
    server.use(
      recordLogin(() => HttpResponse.json(authFixtures.invalidCredentials, { status: 401 })),
    );
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '000000');
    submit();
    await waitFor(() => {
      expect(errorLine()).toHaveTextContent('Wrong mobile number or PIN. Try again.');
    });
    expect(screen.getByLabelText('PIN')).toHaveValue('');
    expect(screen.getByLabelText('PIN')).toHaveFocus();
    expect(screen.getByLabelText('Mobile number')).toHaveValue('9820012345');
  });

  it('when locked shows the time and disables Sign in until then', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-11-30T08:05:00.000Z') });
    server.use(recordLogin(() => HttpResponse.json(authFixtures.locked, { status: 423 })));
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '000000');
    submit();
    await waitFor(() => {
      expect(errorLine()).toHaveTextContent('Too many tries. Wait 15 minutes and try again.');
    });
    expect(errorLine()).toHaveTextContent('Try again after 1:45 PM');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
    act(() => {
      vi.advanceTimersByTime(10 * 60_000 + 1000);
    });
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('a lock that already ended does not disable Sign in', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-11-30T09:00:00.000Z') });
    server.use(recordLogin(() => HttpResponse.json(authFixtures.locked, { status: 423 })));
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '000000');
    submit();
    await waitFor(() => {
      expect(errorLine()).toHaveTextContent('Too many tries.');
    });
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('rate limited: shows the decision copy and honours Retry-After 0', async () => {
    server.use(
      recordLogin(() =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'Too many requests.', requestId: 'r1' } },
          { status: 429, headers: { 'Retry-After': '0' } },
        ),
      ),
    );
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '000000');
    submit();
    await waitFor(() => {
      expect(errorLine()).toHaveTextContent('Too many tries. Wait a minute and try again.');
    });
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('rate limited: disables Sign in for Retry-After seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.use(
      recordLogin(() =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'Too many requests.', requestId: 'r1' } },
          { status: 429, headers: { 'Retry-After': '60' } },
        ),
      ),
    );
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '000000');
    submit();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
    });
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('puts a server field error under the form', async () => {
    server.use(
      recordLogin(() => HttpResponse.json(authFixtures.validationFailed, { status: 400 })),
    );
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '123456');
    submit();
    await waitFor(() => {
      expect(errorLine()).toHaveTextContent('Enter a 10-digit mobile number.');
    });
  });

  it('on a network failure shows the generic message', async () => {
    server.use(http.post(LOGIN, () => HttpResponse.error()));
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '123456');
    submit();
    await waitFor(() => {
      expect(errorLine()).toHaveTextContent('Something went wrong. Try again.');
    });
  });

  it('sends one request for a double submit', async () => {
    server.use(
      recordLogin(async () => {
        await delay(100);
        return HttpResponse.json(authFixtures.invalidCredentials, { status: 401 });
      }),
    );
    renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '123456');
    submit();
    submit();
    fireEvent.submit(
      screen.getByRole('button', { name: 'Sign in' }).closest('form') ?? document.body,
    );
    await waitFor(() => {
      expect(errorLine()).toHaveTextContent('Wrong mobile number or PIN.');
    });
    expect(bodies).toHaveLength(1);
  });

  it('after signing in goes back to returnTo', async () => {
    setReducedMotion(true);
    server.use(recordLogin(() => HttpResponse.json(authFixtures.ownerMe)));
    const { router } = renderApp('/login?returnTo=%2Fstock%3Ftab%3Dwastage');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '123456');
    submit();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/stock');
    });
    expect(router.state.location.search).toBe('?tab=wastage');
  });

  it('ignores an unsafe returnTo', async () => {
    setReducedMotion(true);
    server.use(recordLogin(() => HttpResponse.json(authFixtures.ownerMe)));
    const { router } = renderApp('/login?returnTo=%2F%2Fevil.com');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '123456');
    submit();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/dashboard');
    });
  });

  it('plays the intro before leaving when motion is allowed', async () => {
    server.use(recordLogin(() => HttpResponse.json(authFixtures.ownerMe)));
    const { router } = renderApp('/login');
    await screen.findByLabelText('Mobile number');
    fill('9820012345', '123456');
    submit();
    await screen.findByTestId('login-intro');
    expect(router.state.location.pathname).toBe('/login');
    await waitFor(
      () => {
        expect(router.state.location.pathname).toBe('/dashboard');
      },
      { timeout: 2000 },
    );
  });

  it.each([
    ['signed-out', 'You signed out.'],
    ['session-ended', 'Your session ended. Sign in again.'],
  ])('shows the %s notice', async (notice, copy) => {
    renderApp(`/login?notice=${notice}`);
    expect(await screen.findByRole('status')).toHaveTextContent(copy);
  });

  it('skips the form when already signed in', async () => {
    server.use(http.get('/api/admin/v1/auth/me', () => HttpResponse.json(authFixtures.ownerMe)));
    const { router } = renderApp('/login?returnTo=%2Fpayments');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/payments');
    });
  });
});
