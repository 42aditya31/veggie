import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { sessionFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetUiStore, useUiStore } from '@/features/shell';

import { server } from '../../../../test/msw-server';
import { renderPos } from '../../../../test/render';
import { resetSessionStore, useSessionStore } from '../stores/session-store';
import { SignInScreen } from './SignInScreen';

const options = sessionFixtures.options;

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  useSessionStore.getState().pairedAs('POS-01');
  useUiStore.getState().toSignIn(null);
});

const counter = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
const cashier = (short: string) => screen.getByRole('button', { name: new RegExp(`^${short}`) });
const signInButton = () => screen.getByRole('button', { name: /^Sign in/ });
const typePin = (pin: string) => userEvent.keyboard(pin);

async function ready() {
  renderPos(<SignInScreen />);
  await screen.findByRole('button', { name: /^Counter 1/ });
}

describe('SignInScreen (05 §C.2)', () => {
  it('shows the header, every counter and the paired one preselected', async () => {
    await ready();
    expect(screen.getByRole('heading', { name: 'Sign in to a counter' })).toBeInTheDocument();
    expect(
      screen.getByText('Each cashier bills under their own ID. Bills and edits are logged to it.'),
    ).toBeInTheDocument();
    expect(counter('Counter 1')).toHaveAttribute('aria-pressed', 'true');
    expect(counter('Counter 1')).toHaveTextContent('Free');
  });

  it('shows other counters read-only, with who is on them; a locked one says Locked', async () => {
    await ready();
    expect(counter('Counter 2')).toBeDisabled();
    expect(counter('Counter 2')).toHaveTextContent('In use · Pooja');
    expect(counter('Counter 3')).toBeDisabled();
    expect(counter('Counter 3')).toHaveTextContent('Locked');
  });

  it('lists cashiers with code and role, and the PIN hint until one is picked', async () => {
    await ready();
    expect(cashier('Ramesh')).toHaveTextContent('CSH-001 · Cashier');
    expect(cashier('Sunita')).toHaveTextContent('CSH-003 · Manager');
    expect(screen.getByText('Pick your name first')).toBeInTheDocument();
    await userEvent.click(cashier('Ramesh'));
    expect(screen.queryByText('Pick your name first')).not.toBeInTheDocument();
    expect(signInButton()).toHaveTextContent('Sign in as Ramesh on Counter 1');
  });

  it('checks the confirmed order on the client: name first, then the PIN', async () => {
    await ready();
    await userEvent.click(signInButton());
    expect(screen.getByRole('alert')).toHaveTextContent('Pick your name');
    await userEvent.click(cashier('Ramesh'));
    await typePin('12');
    await userEvent.click(signInButton());
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your 4-digit PIN');
  });

  it('types the PIN from the keyboard and the keypad, at most 4 digits; C clears it', async () => {
    await ready();
    await userEvent.click(cashier('Ramesh'));
    await typePin('12345');
    expect(screen.getByLabelText('PIN, 4 of 4 digits')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear PIN' }));
    expect(screen.getByLabelText('PIN, 0 of 4 digits')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '7' }));
    await userEvent.keyboard('{Backspace}');
    expect(screen.getByLabelText('PIN, 0 of 4 digits')).toBeInTheDocument();
  });

  it('shows the takeover note when someone else is on the picked counter', async () => {
    server.use(
      http.get('/api/pos/v1/session/options', () =>
        HttpResponse.json({
          ...options,
          terminals: [
            {
              ...options.terminals[0],
              status: 'in_use',
              inUseBy: { cashierCode: 'CSH-002', shortName: 'Pooja' },
            },
          ],
        }),
      ),
    );
    await ready();
    await userEvent.click(cashier('Ramesh'));
    expect(
      screen.getByText('Signing in here ends Pooja’s session on Counter 1.'),
    ).toBeInTheDocument();
    await userEvent.click(cashier('Pooja'));
    expect(screen.queryByText(/Signing in here ends/)).not.toBeInTheDocument();
  });

  it('a wrong PIN shows the server message and clears the PIN', async () => {
    server.use(
      http.post('/api/pos/v1/session', () =>
        HttpResponse.json(
          { error: { code: 'WRONG_PIN', message: 'Wrong PIN. Try again.', requestId: 'r' } },
          { status: 422 },
        ),
      ),
    );
    await ready();
    await userEvent.click(cashier('Ramesh'));
    await typePin('1112{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong PIN. Try again.');
    expect(screen.getByLabelText('PIN, 0 of 4 digits')).toBeInTheDocument();
  });

  it('signs in: one request even on a double Enter, toast, billing', async () => {
    let calls = 0;
    let body: unknown;
    server.use(
      http.post('/api/pos/v1/session', async ({ request }) => {
        calls += 1;
        body = await request.json();
        await new Promise((r) => setTimeout(r, 30));
        return HttpResponse.json(sessionFixtures.signInResponse, { status: 201 });
      }),
    );
    await ready();
    await userEvent.click(cashier('Ramesh'));
    await typePin('1111{Enter}{Enter}');
    await waitFor(() => {
      expect(useUiStore.getState().screen).toEqual({ kind: 'billing' });
    });
    expect(calls).toBe(1);
    expect(body).toEqual({ terminalCode: 'POS-01', cashierCode: 'CSH-001', pin: '1111' });
    expect(useUiStore.getState().toastMessage?.text).toBe('Ramesh signed in on Counter 1');
    expect(useSessionStore.getState()).toMatchObject({ status: 'signedIn', sessionId: 9412 });
  });

  it('says the paired counter is locked without calling the server', async () => {
    server.use(
      http.get('/api/pos/v1/session/options', () =>
        HttpResponse.json({
          ...options,
          terminals: [{ ...options.terminals[0], status: 'locked', selectable: false }],
        }),
      ),
    );
    await ready();
    await userEvent.click(cashier('Ramesh'));
    await typePin('1111');
    await userEvent.click(signInButton());
    expect(screen.getByRole('alert')).toHaveTextContent('This counter is locked by the owner');
  });

  it('shows the forced sign-out pill (05 §C.13)', async () => {
    useUiStore.getState().toSignIn('Counter locked from the back office');
    await ready();
    expect(screen.getByText('Counter locked from the back office')).toBeInTheDocument();
  });

  it('says so when there are no cashiers', async () => {
    server.use(
      http.get('/api/pos/v1/session/options', () =>
        HttpResponse.json({ ...options, cashiers: [] }),
      ),
    );
    await ready();
    expect(screen.getByText('No cashiers yet. Add one in the back office.')).toBeInTheDocument();
  });

  it('offers Try again when the options fail to load', async () => {
    server.use(
      http.get('/api/pos/v1/session/options', () =>
        HttpResponse.json(
          {
            error: {
              code: 'INTERNAL',
              message: 'Something went wrong. Try again.',
              requestId: 'req-9',
            },
          },
          { status: 500 },
        ),
      ),
    );
    renderPos(<SignInScreen />);
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent('Something went wrong. Try again.');
    expect(within(notice).getByText(/req-9/)).toBeInTheDocument();
    expect(within(notice).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
