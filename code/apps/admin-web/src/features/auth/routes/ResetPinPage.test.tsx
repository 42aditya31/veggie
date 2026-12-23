import { fireEvent, screen } from '@testing-library/react';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import { server } from '../../../../test/msw-server';
import { renderApp } from '../../../../test/render';

const RESET = '/api/admin/v1/auth/owner-recovery';
const KEY = authFixtures.ownerRecoveryRequest.setupKey;

const fill = (newPin: string, confirmPin: string, setupKey: string) => {
  fireEvent.change(screen.getByLabelText('New PIN'), { target: { value: newPin } });
  fireEvent.change(screen.getByLabelText('Confirm new PIN'), { target: { value: confirmPin } });
  fireEvent.change(screen.getByLabelText('Setup key'), { target: { value: setupKey } });
};
const submit = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Reset PIN' }));
};
const errorLine = () => screen.getByTestId('reset-error');

const bodies: unknown[] = [];
const recordReset = (respond: () => Response) =>
  http.post(RESET, async ({ request }) => {
    bodies.push(await request.json());
    return respond();
  });

afterEach(() => {
  bodies.length = 0;
});

describe('/reset-pin (spec 17 §2.5)', () => {
  it('is reached from the sign-in card', async () => {
    renderApp('/login');
    fireEvent.click(await screen.findByRole('link', { name: 'Owner? Use the setup key' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Reset the owner PIN' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Reset owner PIN · Veggie Point Admin');
  });

  it('checks the form before sending: 6 digits, the same PIN twice, a key', async () => {
    renderApp('/reset-pin');
    await screen.findByLabelText('New PIN');
    submit();
    expect(errorLine()).toHaveTextContent('Enter a 6-digit PIN.');
    fill('482913', '482914', KEY);
    submit();
    expect(errorLine()).toHaveTextContent("The PINs don't match.");
    expect(screen.getByLabelText('Confirm new PIN')).toHaveFocus();
    fill('482913', '482913', '  ');
    submit();
    expect(errorLine()).toHaveTextContent('Enter the setup key.');
    expect(bodies).toHaveLength(0);
  });

  it('resets, then opens sign-in with a notice', async () => {
    server.use(recordReset(() => new HttpResponse(null, { status: 204 })));
    renderApp('/reset-pin');
    await screen.findByLabelText('New PIN');
    fill('482913', '482913', ` ${KEY} `);
    submit();
    expect(
      await screen.findByText('Your PIN was reset. Sign in with the new PIN.'),
    ).toBeInTheDocument();
    expect(bodies).toEqual([{ newPin: '482913', confirmPin: '482913', setupKey: KEY }]);
  });

  it('shows a wrong key under its field and keeps what was typed', async () => {
    server.use(
      recordReset(() => HttpResponse.json(authFixtures.ownerRecoveryWrongKey, { status: 400 })),
    );
    renderApp('/reset-pin');
    await screen.findByLabelText('New PIN');
    fill('482913', '482913', 'vpsk_wrong');
    submit();
    expect(await screen.findByText('Wrong setup key. Check it and try again.')).toBeInTheDocument();
    expect(screen.getByLabelText('Setup key')).toHaveFocus();
    expect(screen.getByLabelText('Setup key')).toHaveValue('vpsk_wrong');
  });

  it('shows why a key is refused, without the global access toast', async () => {
    server.use(
      recordReset(() => HttpResponse.json(authFixtures.ownerRecoveryKeyUsed, { status: 403 })),
    );
    renderApp('/reset-pin');
    await screen.findByLabelText('New PIN');
    fill('482913', '482913', KEY);
    submit();
    expect(
      await screen.findByText('This setup key was already used. Make a new one on the server.'),
    ).toBeInTheDocument();
    expect(screen.queryByText("You don't have access to this.")).not.toBeInTheDocument();
  });
});
