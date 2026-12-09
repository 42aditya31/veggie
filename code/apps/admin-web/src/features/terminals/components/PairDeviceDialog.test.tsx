import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { posAdminFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/query-client';
import { ToastProvider } from '@/shared/ui';

import { server } from '../../../../test/msw-server';
import { PairDeviceDialog } from './PairDeviceDialog';

const fresh = posAdminFixtures.terminals.items[1];
if (fresh === undefined) throw new Error('fixture');

afterEach(() => {
  vi.useRealTimers();
});

describe('Pair device dialog (03 C.15)', () => {
  it('once the device pairs: one toast, and it closes after 2 s despite re-renders', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    server.use(
      http.post('*/api/admin/v1/terminals/:code/pairing-codes', () =>
        HttpResponse.json(
          { code: 'K7QM-3XTP', expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() },
          { status: 201 },
        ),
      ),
    );
    const client = createQueryClient();
    const onClose = vi.fn();
    // A new onClose on every render, as the page passes it.
    const view = (paired: boolean) => (
      <QueryClientProvider client={client}>
        <ToastProvider />
        <PairDeviceDialog
          terminal={{ ...fresh, paired }}
          onClose={() => {
            onClose();
          }}
        />
      </QueryClientProvider>
    );
    const r = render(view(false));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(screen.getByText('K7QM-3XTP')).toBeInTheDocument();
    r.rerender(view(true));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    // The page re-renders (its terminal list refreshes) and passes a new onClose: the auto-close
    // must not restart and the toast must not repeat.
    r.rerender(view(true));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_100);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('Counter 3 paired')).toHaveLength(1);
  });
});
