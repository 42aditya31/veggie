import { http, HttpResponse } from 'msw';

/** Server pings every 15 s (13 §7). */
const PING_MS = 15_000;

/**
 * #91 for `dev:mock` and tests: an open, quiet stream that only pings, so the client stays live
 * and never reconnect-loops. Tests that need events replace it with `server.use`.
 */
export const eventsHandlers = [
  http.get('*/api/admin/v1/events/stream', ({ request }) => {
    const encoder = new TextEncoder();
    let timer: ReturnType<typeof setInterval> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        timer = setInterval(() => {
          controller.enqueue(encoder.encode(': ping\n\n'));
        }, PING_MS);
        request.signal.addEventListener('abort', () => {
          clearInterval(timer);
        });
      },
      cancel() {
        clearInterval(timer);
      },
    });
    return new HttpResponse(body, {
      headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' },
    });
  }),
];
