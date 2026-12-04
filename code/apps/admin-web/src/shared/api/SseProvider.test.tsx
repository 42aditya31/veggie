import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { activityFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { sessionEvents } from './session-events';
import { SseProvider, useSseStatus } from './SseProvider';

const STREAM = '*/api/admin/v1/events/stream';

/** One controllable stream per request; `requests` records each one. */
function streamHandler() {
  const encoder = new TextEncoder();
  const requests: Request[] = [];
  const controllers: ReadableStreamDefaultController<Uint8Array>[] = [];
  server.use(
    http.get(STREAM, ({ request }) => {
      requests.push(request);
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          controllers.push(c);
        },
      });
      return new HttpResponse(body, { headers: { 'content-type': 'text/event-stream' } });
    }),
  );
  return {
    requests,
    send: (text: string) => controllers.at(-1)?.enqueue(encoder.encode(text)),
    end: () => controllers.at(-1)?.close(),
  };
}

function StatusProbe() {
  return <p data-testid="status">{useSseStatus()}</p>;
}

function renderProvider() {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const view = render(
    <QueryClientProvider client={client}>
      <SseProvider>
        <StatusProbe />
      </SseProvider>
    </QueryClientProvider>,
  );
  return { ...view, invalidate };
}

const message = (data: unknown) =>
  `id: ${String((data as { seq: number }).seq)}\nevent: x\ndata: ${JSON.stringify(data)}\n\n`;

let stopListening: (() => void) | undefined;
afterEach(() => {
  stopListening?.();
  stopListening = undefined;
});

describe('SseProvider (03 B.10.6)', () => {
  it('opens one stream, goes live, and invalidates the keys of each event', async () => {
    const s = streamHandler();
    const { invalidate, unmount } = renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('live');
    });
    expect(s.requests).toHaveLength(1);
    expect(s.requests[0]?.headers.get('accept')).toBe('text/event-stream');
    act(() => {
      s.send(message(activityFixtures.stream.changed));
    });
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['employees'] });
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['activity'] });
    unmount();
  });

  it('aborts the stream on unmount', async () => {
    const s = streamHandler();
    const { unmount } = renderProvider();
    await waitFor(() => {
      expect(s.requests).toHaveLength(1);
    });
    unmount();
    expect(s.requests[0]?.signal.aborted).toBe(true);
  });

  it('ends the session on 401', async () => {
    server.use(
      http.get(STREAM, () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'Sign in again.', requestId: 'r' } },
          { status: 401 },
        ),
      ),
    );
    const events: string[] = [];
    stopListening = sessionEvents.subscribe((e) => events.push(e));
    const { unmount } = renderProvider();
    await waitFor(() => {
      expect(events).toEqual(['unauthenticated']);
    });
    unmount();
  });

  it('after a resumed reconnect refetches counters and dashboard', async () => {
    const s = streamHandler();
    const { invalidate, unmount } = renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('live');
    });
    act(() => {
      s.send(message(activityFixtures.stream.changed));
      s.end();
    });
    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('reconnecting');
    });
    await waitFor(
      () => {
        expect(s.requests).toHaveLength(2);
      },
      { timeout: 3000 },
    );
    expect(s.requests[1]?.headers.get('last-event-id')).toBe('1042');
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['terminals'] });
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['dashboard'] });
    expect(invalidate).not.toHaveBeenCalledWith();
    unmount();
  });

  it('after a reconnect that could not resume (no seq yet) refetches everything', async () => {
    const s = streamHandler();
    const { invalidate, unmount } = renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('live');
    });
    act(() => {
      s.end();
    });
    await waitFor(
      () => {
        expect(invalidate).toHaveBeenCalledWith();
      },
      { timeout: 3000 },
    );
    expect(s.requests[1]?.headers.has('last-event-id')).toBe(false);
    unmount();
  });
});
