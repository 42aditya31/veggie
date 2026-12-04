import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from './msw-server';
import { renderApp } from './render';

const ME = '/api/admin/v1/auth/me';
const STREAM = '*/api/admin/v1/events/stream';
const unauthenticated = () =>
  HttpResponse.json(
    { error: { code: 'UNAUTHENTICATED', message: 'Sign in again.', requestId: 'r' } },
    { status: 401 },
  );

/** Records every stream request and keeps each one open until it is aborted. */
function recordStreams() {
  const requests: Request[] = [];
  server.use(
    http.get(STREAM, ({ request }) => {
      requests.push(request);
      return new HttpResponse(new ReadableStream<Uint8Array>(), {
        headers: { 'content-type': 'text/event-stream' },
      });
    }),
  );
  return requests;
}

describe('live updates in the signed-in app (03 B.10.6 lifecycle)', () => {
  it('opens one stream with the shell and closes it on sign-out', async () => {
    server.use(http.get(ME, () => HttpResponse.json(authFixtures.ownerMe)));
    const streams = recordStreams();
    const { router } = renderApp('/stock');
    await screen.findByRole('navigation', { name: 'Main' });
    await waitFor(() => {
      expect(streams).toHaveLength(1);
    });

    server.use(http.get(ME, unauthenticated));
    fireEvent.click(screen.getByRole('button', { name: /Anil Shah/ }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    // The router state moves first; the signed-in tree unmounts on React's next commit.
    await waitFor(() => {
      expect(streams[0]?.signal.aborted).toBe(true);
    });
    await screen.findByRole('heading', { name: 'Sign in to the back office' });
    expect(streams).toHaveLength(1);
  });

  it('a 401 on the stream ends the session like any other 401', async () => {
    server.use(
      http.get(ME, () => HttpResponse.json(authFixtures.ownerMe)),
      http.get(STREAM, unauthenticated),
    );
    const { router } = renderApp('/stock');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(router.state.location.search).toBe('?returnTo=%2Fstock&notice=session-ended');
  });
});
