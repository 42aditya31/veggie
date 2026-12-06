import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RuntimeContext, type Runtime } from '../runtime';
import { resetUiStore, useUiStore } from '../stores/ui-store';
import { ConnectivityOverlay } from './ConnectivityOverlay';

const runtime = (tryNow = vi.fn()): Runtime => ({
  connectivity: { reportFailure: vi.fn(), tryNow, stop: vi.fn() },
  startLive: vi.fn(),
});

beforeEach(() => {
  resetUiStore();
});

describe('ConnectivityOverlay (05 §C.12)', () => {
  it('renders nothing while connected', () => {
    render(<ConnectivityOverlay />, {
      wrapper: ({ children }) => <RuntimeContext value={runtime()}>{children}</RuntimeContext>,
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('shows the copy, the last try and a Try again button that probes at once', async () => {
    const tryNow = vi.fn();
    act(() => {
      useUiStore.getState().showConnectivity(Date.parse('2026-11-28T14:12:00.000Z'));
    });
    render(<ConnectivityOverlay />, {
      wrapper: ({ children }) => (
        <RuntimeContext value={runtime(tryNow)}>{children}</RuntimeContext>
      ),
    });
    const dialog = screen.getByRole('alertdialog', { name: "Can't reach the server" });
    expect(dialog).toHaveTextContent('Check the shop internet. This bill is kept on the screen.');
    expect(dialog).toHaveTextContent('Last tried 7:42 PM');
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(tryNow).toHaveBeenCalledTimes(1);
  });

  it('says "Trying again…" while a probe runs', () => {
    act(() => {
      useUiStore.getState().showConnectivity(0);
      useUiStore.getState().setProbing(true);
    });
    render(<ConnectivityOverlay />, {
      wrapper: ({ children }) => <RuntimeContext value={runtime()}>{children}</RuntimeContext>,
    });
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Trying again…');
  });
});
