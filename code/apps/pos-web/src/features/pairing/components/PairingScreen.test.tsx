import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore, useSessionStore } from '@/features/sign-in';
import { deviceKeys } from '@/shared/api/query-keys';

import { server } from '../../../../test/msw-server';
import { renderPos, testRuntime } from '../../../../test/render';
import { PairingScreen } from './PairingScreen';

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  useUiStore.getState().toPairing(null);
});

const field = () => screen.getByRole('textbox', { name: 'Pairing code' });

describe('PairingScreen (05 §C.1)', () => {
  it('shows the new copy (C.16)', () => {
    renderPos(<PairingScreen />);
    expect(screen.getByRole('heading', { name: 'Pair this counter' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Type the code from the back office: Cashiers & POS → this counter → Pair device.',
      ),
    ).toBeInTheDocument();
    expect(field()).toHaveAttribute('placeholder', 'XXXX-XXXX');
    expect(screen.getByRole('button', { name: /Pair counter/ })).toBeInTheDocument();
  });

  it('shows the code as XXXX-XXXX while typing', async () => {
    renderPos(<PairingScreen />);
    await userEvent.type(field(), 'k7qm 3xtp');
    expect(field()).toHaveValue('K7QM-3XTP');
  });

  it('checks the code before calling the server', async () => {
    let called = false;
    server.use(
      http.post('/api/pos/v1/device/pairing', () => {
        called = true;
        return HttpResponse.json({}, { status: 500 });
      }),
    );
    renderPos(<PairingScreen />);
    await userEvent.type(field(), 'K7Q{Enter}');
    expect(
      await screen.findByText('Enter the 8-character code from the back office.'),
    ).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('shows the server message for a wrong or expired code', async () => {
    server.use(
      http.post('/api/pos/v1/device/pairing', () =>
        HttpResponse.json(
          {
            error: {
              code: 'PAIRING_CODE_INVALID',
              message: 'This code is wrong or has expired. Ask for a new code.',
              requestId: 'r',
            },
          },
          { status: 422 },
        ),
      ),
    );
    renderPos(<PairingScreen />);
    await userEvent.type(field(), 'K7QM3XTP');
    await userEvent.click(screen.getByRole('button', { name: /Pair counter/ }));
    expect(
      await screen.findByText('This code is wrong or has expired. Ask for a new code.'),
    ).toBeInTheDocument();
    expect(useUiStore.getState().screen.kind).toBe('pairing');
  });

  it('pairs: toast, live updates, device config loaded, sign-in screen', async () => {
    const runtime = testRuntime();
    const { client } = renderPos(<PairingScreen />, runtime);
    await userEvent.type(field(), 'K7QM3XTP{Enter}');
    await waitFor(() => {
      expect(useUiStore.getState().screen).toEqual({ kind: 'signIn', notice: null });
    });
    expect(useUiStore.getState().toastMessage?.text).toBe('Paired with Counter 1');
    expect(useSessionStore.getState()).toMatchObject({
      status: 'signedOut',
      terminalCode: 'POS-01',
    });
    expect(runtime.startLive).toHaveBeenCalledTimes(1);
    // Printing needs the paper width and shop header right away (05 §D.7.3).
    await waitFor(() => {
      expect(client.getQueryData(deviceKeys.config)).toMatchObject({
        terminal: { code: 'POS-01' },
      });
    });
  });

  it('keeps the code and shows the blocking state when the server is unreachable', async () => {
    server.use(http.post('/api/pos/v1/device/pairing', () => HttpResponse.error()));
    const runtime = testRuntime();
    renderPos(<PairingScreen />, runtime);
    await userEvent.type(field(), 'K7QM3XTP{Enter}');
    await waitFor(() => {
      expect(runtime.connectivity.reportFailure).toHaveBeenCalledTimes(1);
    });
    expect(field()).toHaveValue('K7QM-3XTP');
  });

  it('shows the notice pill after an unpair (05 §C.13)', () => {
    useUiStore.getState().toPairing('You were signed out from the back office');
    renderPos(<PairingScreen />);
    expect(screen.getByText('You were signed out from the back office')).toBeInTheDocument();
  });
});
