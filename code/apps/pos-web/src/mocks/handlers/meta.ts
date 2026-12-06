import { metaFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';

/**
 * Meta #18 and the event stream #17: a stream that stays open and only pings (13 §9).
 * minClientVersion is pos-api's default (0.0.0): the fixture's would force the update reload.
 */
export const metaHandlers = [
  http.get('/api/pos/v1/meta', () =>
    HttpResponse.json({ ...metaFixtures.meta, minClientVersion: '0.0.0' }),
  ),
  http.get('/api/pos/v1/events/stream', () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(': ping\n\n'));
      },
    });
    return new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream' } });
  }),
];
