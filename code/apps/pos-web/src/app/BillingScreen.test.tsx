import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { sessionFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore, useSessionStore } from '@/features/sign-in';
import { formatTime } from '@/shared/lib/format';

import { server } from '../../test/msw-server';
import { renderPos } from '../../test/render';
import { BillingScreen } from './BillingScreen';

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  useSessionStore.getState().signedIn(9412, 'POS-01');
  useUiStore.getState().toBilling();
});

describe('Billing top bar (05 §C.3.1, M1 part)', () => {
  it('shows the counter, the cashier line and the next-bill preview', async () => {
    renderPos(<BillingScreen />);
    const button = await screen.findByRole('button', { name: /Counter 1/ });
    expect(button).toHaveTextContent('POS-01');
    expect(button).toHaveTextContent('Ramesh · cashier · CSH-001');
    expect(await screen.findByText('VP-C-2627-000213')).toBeInTheDocument();
  });
});

describe('Cashier menu (05 §C.9)', () => {
  it('opens from the counter button with name, counter, start time and today’s stats', async () => {
    renderPos(<BillingScreen />);
    await userEvent.click(await screen.findByRole('button', { name: /Counter 1/ }));
    const menu = screen.getByRole('dialog', { name: 'Ramesh Yadav · CSH-001' });
    const since = formatTime(sessionFixtures.current.session.startedAt);
    expect(menu).toHaveTextContent(`Counter 1 (POS-01) · Main counter · entrance · since ${since}`);
    await waitFor(() => {
      expect(within(menu).getByText('My bills today').nextSibling).toHaveTextContent('5');
    });
    expect(within(menu).getByText('My sales').nextSibling).toHaveTextContent('₹1,286');
  });

  it('shows — when the stats cannot load', async () => {
    server.use(
      http.get('/api/pos/v1/session/summary', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'x', requestId: 'r' } },
          { status: 500 },
        ),
      ),
    );
    renderPos(<BillingScreen />);
    await userEvent.click(await screen.findByRole('button', { name: /Counter 1/ }));
    const menu = screen.getByRole('dialog');
    await within(menu).findByRole('button', { name: 'Try again' });
    expect(within(menu).getByText('My bills today').nextSibling).toHaveTextContent('—');
  });

  it('signs out at once, then tells the server (W2)', async () => {
    let deleted = false;
    server.use(
      http.delete('/api/pos/v1/session', async () => {
        await new Promise((r) => setTimeout(r, 50));
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPos(<BillingScreen />);
    await userEvent.click(await screen.findByRole('button', { name: /Counter 1/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign out · switch cashier' }));
    expect(useUiStore.getState().screen).toEqual({ kind: 'signIn', notice: null });
    expect(useSessionStore.getState().status).toBe('signedOut');
    expect(deleted).toBe(false);
    await waitFor(() => {
      expect(deleted).toBe(true);
    });
  });

  it('closes on a click outside and on Esc', async () => {
    renderPos(<BillingScreen />);
    await userEvent.click(await screen.findByRole('button', { name: /Counter 1/ }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Counter 1/ }));
    await userEvent.click(screen.getByTestId('popover-catcher'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
