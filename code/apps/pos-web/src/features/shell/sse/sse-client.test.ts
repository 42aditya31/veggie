import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createSseClient,
  createSseParser,
  DEAD_STREAM_MS,
  type SseMessage,
  type SseStatus,
} from './sse-client';

const parse = (...chunks: string[]) => {
  const out: SseMessage[] = [];
  const parser = createSseParser((m) => out.push(m));
  for (const c of chunks) parser.push(c);
  return out;
};

const WIRE = 'id: 7\nevent: stock.changed\ndata: {"seq":7}\n\n';

describe('createSseParser', () => {
  it('parses one message', () => {
    expect(parse(WIRE)).toEqual([{ id: '7', event: 'stock.changed', data: '{"seq":7}' }]);
  });

  it('accepts CRLF and CR line ends', () => {
    expect(parse(WIRE.replaceAll('\n', '\r\n'))).toEqual(parse(WIRE));
    expect(parse(WIRE.replaceAll('\n', '\r'))).toEqual(parse(WIRE));
  });

  it('parses the same whatever the chunk boundaries', () => {
    const crlf = WIRE.replaceAll('\n', '\r\n');
    for (const text of [WIRE, crlf]) {
      for (let i = 1; i < text.length; i += 1) {
        expect(parse(text.slice(0, i), text.slice(i))).toEqual(parse(text));
      }
    }
  });

  it('joins several data lines with a newline', () => {
    expect(parse('data: a\ndata: b\n\n')).toEqual([{ id: null, event: 'message', data: 'a\nb' }]);
  });

  it('ignores comments such as the ping', () => {
    expect(parse(': ping\n\n', WIRE)).toHaveLength(1);
  });

  it('reads a field with no space after the colon', () => {
    expect(parse('id:3\nevent:x\ndata:{}\n\n')).toEqual([{ id: '3', event: 'x', data: '{}' }]);
  });
});

/** A fetch whose responses the test feeds by hand. */
function fakeServer() {
  const encoder = new TextEncoder();
  const calls: { headers: Record<string, string>; init: RequestInit }[] = [];
  const streams: { push(text: string): void; end(): void }[] = [];
  const statuses: number[] = [];
  const fetchImpl = vi.fn((_url: string, init: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    calls.push({ headers, init });
    const status = statuses.shift() ?? 200;
    let ctrl: ReadableStreamDefaultController<Uint8Array> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        ctrl = c;
      },
    });
    init.signal?.addEventListener('abort', () => {
      try {
        ctrl?.error(new DOMException('aborted', 'AbortError'));
      } catch {
        // already closed
      }
    });
    streams.push({
      push: (text) => ctrl?.enqueue(encoder.encode(text)),
      end: () => ctrl?.close(),
    });
    return Promise.resolve(new Response(body, { status }));
  });
  return { fetchImpl, calls, streams, statuses };
}

function setup() {
  const server = fakeServer();
  const messages: SseMessage[] = [];
  const statuses: SseStatus[] = [];
  const onUnauthorized = vi.fn();
  const onReconnected = vi.fn();
  const client = createSseClient({
    url: '/api/pos/v1/events/stream',
    headers: { 'X-VP-Client': 'pos-web@test' },
    onMessage: (m) => messages.push(m),
    onStatus: (s) => statuses.push(s),
    onUnauthorized,
    onReconnected,
    fetch: server.fetchImpl,
    random: () => 0.5, // no jitter: 0.5 is the middle of ±20 %
  });
  return { server, messages, statuses, onUnauthorized, onReconnected, client };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

describe('createSseClient (05 §B.8.2)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens the stream with the SSE headers and same-origin cookies, then goes live', async () => {
    const t = setup();
    t.client.start();
    await flush();
    expect(t.server.calls[0]?.headers).toEqual({
      accept: 'text/event-stream',
      'x-vp-client': 'pos-web@test',
    });
    expect(t.server.calls[0]?.init.credentials).toBe('same-origin');
    expect(t.statuses).toEqual(['live']);
    t.server.streams[0]?.push(WIRE);
    await flush();
    expect(t.messages).toEqual([{ id: '7', event: 'stock.changed', data: '{"seq":7}' }]);
    t.client.stop();
  });

  it('reconnects after 1 s with the last seq as Last-Event-ID, and reports the reconnect', async () => {
    const t = setup();
    t.client.start();
    await flush();
    t.server.streams[0]?.push(WIRE);
    t.server.streams[0]?.end();
    await flush();
    expect(t.statuses).toEqual(['live', 'reconnecting']);
    expect(t.onReconnected).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(999);
    expect(t.server.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.server.calls[1]?.headers['last-event-id']).toBe('7');
    expect(t.statuses).toEqual(['live', 'reconnecting', 'live']);
    expect(t.onReconnected).toHaveBeenCalledTimes(1);
    t.client.stop();
  });

  it('backs off 1, 2, 4, 8, then 15 s', async () => {
    const t = setup();
    t.server.statuses.push(503, 503, 503, 503, 503, 503);
    t.client.start();
    await flush();
    for (const wait of [1000, 2000, 4000, 8000, 15000, 15000]) {
      const before = t.server.calls.length;
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(t.server.calls).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(t.server.calls).toHaveLength(before + 1);
    }
    t.client.stop();
  });

  it('resets the backoff to 1 s only after a stream stayed open for 60 s', async () => {
    const t = setup();
    t.server.statuses.push(503, 503);
    t.client.start();
    await flush();
    await vi.advanceTimersByTimeAsync(1000); // 2nd call: 503
    await vi.advanceTimersByTimeAsync(2000); // 3rd call: 200, open
    expect(t.server.calls).toHaveLength(3);
    // A stream that drops within 60 s keeps the backoff growing: next wait is 4 s.
    t.server.streams.at(-1)?.push(WIRE);
    t.server.streams.at(-1)?.end();
    await flush();
    await vi.advanceTimersByTimeAsync(3999);
    expect(t.server.calls).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.server.calls).toHaveLength(4);
    // This one stays open for 60 s, then drops: back to 1 s.
    await vi.advanceTimersByTimeAsync(60_000 - 1);
    t.server.streams.at(-1)?.push(': ping\n\n');
    await vi.advanceTimersByTimeAsync(1);
    t.server.streams.at(-1)?.end();
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.server.calls).toHaveLength(5);
    t.client.stop();
  });

  it('reconnects at once when asked (online, tab visible), skipping the wait', async () => {
    const t = setup();
    t.server.statuses.push(503);
    t.client.start();
    await flush();
    expect(t.server.calls).toHaveLength(1);
    t.client.reconnectNow();
    await flush();
    expect(t.server.calls).toHaveLength(2);
    t.client.stop();
  });

  it('adds up to 20 % jitter to the wait', async () => {
    const server = fakeServer();
    server.statuses.push(503);
    const client = createSseClient({
      url: '/s',
      onMessage: vi.fn(),
      onStatus: vi.fn(),
      onUnauthorized: vi.fn(),
      onReconnected: vi.fn(),
      fetch: server.fetchImpl,
      random: () => 1,
    });
    client.start();
    await flush();
    await vi.advanceTimersByTimeAsync(1199);
    expect(server.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(server.calls).toHaveLength(2);
    client.stop();
  });

  it('stops and reports a 401 once, without reconnecting', async () => {
    const t = setup();
    t.server.statuses.push(401);
    t.client.start();
    await flush();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.onUnauthorized).toHaveBeenCalledTimes(1);
    expect(t.server.calls).toHaveLength(1);
  });

  it('aborts a stream silent for 45 s and reconnects; a ping keeps it alive', async () => {
    const t = setup();
    t.client.start();
    await flush();
    await vi.advanceTimersByTimeAsync(DEAD_STREAM_MS - 1000);
    t.server.streams[0]?.push(': ping\n\n');
    await flush();
    await vi.advanceTimersByTimeAsync(DEAD_STREAM_MS - 1000);
    expect(t.server.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.statuses.at(-1)).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.server.calls).toHaveLength(2);
    t.client.stop();
  });

  it('stop() aborts the stream and nothing reconnects', async () => {
    const t = setup();
    t.client.start();
    await flush();
    const signal = t.server.calls[0]?.init.signal;
    t.client.stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(signal?.aborted).toBe(true);
    expect(t.server.calls).toHaveLength(1);
  });

  it('a callback that throws closes that stream before the retry opens another', async () => {
    const server = fakeServer();
    const client = createSseClient({
      url: '/s',
      onMessage: () => {
        throw new TypeError('bad event');
      },
      onStatus: vi.fn(),
      onUnauthorized: vi.fn(),
      onReconnected: vi.fn(),
      fetch: server.fetchImpl,
      random: () => 0,
    });
    client.start();
    await flush();
    server.streams[0]?.push(WIRE);
    await flush();
    expect(server.calls[0]?.init.signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.calls).toHaveLength(2);
    client.stop();
  });

  it('aborts and retries a connection whose headers never come within 45 s', async () => {
    const t = setup();
    t.server.fetchImpl.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    t.client.start();
    await vi.advanceTimersByTimeAsync(DEAD_STREAM_MS);
    expect(t.statuses).toEqual(['reconnecting']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.server.fetchImpl).toHaveBeenCalledTimes(2);
    t.client.stop();
  });

  it('says whether a reconnect resumed from a seq or started fresh', async () => {
    const t = setup();
    t.client.start();
    await flush();
    t.server.streams[0]?.end();
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.onReconnected).toHaveBeenLastCalledWith({ resumed: false });
    t.server.streams[1]?.push(WIRE);
    t.server.streams[1]?.end();
    // A message does not reset the backoff (only 60 s open does): the second wait is 2 s.
    await vi.advanceTimersByTimeAsync(2000);
    expect(t.onReconnected).toHaveBeenLastCalledWith({ resumed: true });
    t.client.stop();
  });

  it('stop() during a backoff wait cancels the retry', async () => {
    const t = setup();
    t.client.start();
    await flush();
    t.server.streams[0]?.end();
    await flush();
    t.client.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.server.calls).toHaveLength(1);
  });

  it('a network failure backs off like a dropped stream', async () => {
    const t = setup();
    t.server.fetchImpl.mockImplementationOnce(() =>
      Promise.reject(new TypeError('Failed to fetch')),
    );
    t.client.start();
    await flush();
    expect(t.statuses).toEqual(['reconnecting']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.server.calls).toHaveLength(1);
    expect(t.server.fetchImpl).toHaveBeenCalledTimes(2);
    t.client.stop();
  });
});
