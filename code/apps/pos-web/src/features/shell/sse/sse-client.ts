/**
 * Fetch-based SSE reader (05 §B.8, same design as admin-web's 03 B.10.6 client). Not `EventSource`: that hides the `: ping` comments needed
 * to spot a dead stream and cannot set `Last-Event-ID` on a reconnect. No library.
 */

export interface SseMessage {
  /** The `id:` of this message (the event `seq`), or null when it had none. */
  id: string | null;
  event: string;
  data: string;
}

export type SseStatus = 'live' | 'reconnecting';

/** No bytes (an event or a `: ping`, sent every 15 s) for this long → the stream is dead (13 §7). */
export const DEAD_STREAM_MS = 45_000;
/** Waits before each retry; the last one repeats (05 §B.8.2). */
export const BACKOFF_MS = [1000, 2000, 4000, 8000, 15_000] as const;
/** ±20 % around each wait. */
const JITTER = 0.2;
/** A stream open this long resets the backoff to the first wait. */
export const STABLE_MS = 60_000;

const LINE_END = /\r\n|\r|\n/;

/** The minimal SSE parser: `id`, `event`, `data` fields, comments, any line ending, any chunking. */
export function createSseParser(onMessage: (message: SseMessage) => void): {
  push(text: string): void;
} {
  let buffer = '';
  let skipLf = false;
  let data: string[] = [];
  let event = '';
  let id: string | null = null;

  const line = (text: string) => {
    if (text === '') {
      if (data.length > 0)
        onMessage({ id, event: event === '' ? 'message' : event, data: data.join('\n') });
      data = [];
      event = '';
      id = null;
      return;
    }
    if (text.startsWith(':')) return;
    const colon = text.indexOf(':');
    const field = colon === -1 ? text : text.slice(0, colon);
    let value = colon === -1 ? '' : text.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'data') data.push(value);
    else if (field === 'event') event = value;
    else if (field === 'id' && !value.includes('\0')) id = value;
  };

  return {
    push(text) {
      // A CR that ended the last chunk may be the first half of a CRLF split across chunks.
      buffer += skipLf && text.startsWith('\n') ? text.slice(1) : text;
      skipLf = false;
      for (;;) {
        const match = LINE_END.exec(buffer);
        if (!match) return;
        const rest = match.index + match[0].length;
        if (match[0] === '\r' && rest === buffer.length) skipLf = true;
        line(buffer.slice(0, match.index));
        buffer = buffer.slice(rest);
      }
    },
  };
}

export interface SseClientOptions {
  url: string;
  /** Extra request headers (X-VP-Client for log correlation). */
  headers?: Record<string, string>;
  onMessage(message: SseMessage): void;
  onStatus(status: SseStatus): void;
  /** The server said 401: the client has stopped; the session is over. */
  onUnauthorized(): void;
  /**
   * A stream opened again after one had been open before. `resumed` is false when no seq had
   * arrived yet: the server could not replay the gap, so everything may be stale.
   */
  onReconnected(info: { resumed: boolean }): void;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  random?: () => number;
}

export function createSseClient(options: SseClientOptions): {
  start(): void;
  stop(): void;
  /** Skip a pending backoff wait (window `online`, tab visible again). */
  reconnectNow(): void;
} {
  const doFetch = options.fetch ?? ((url: string, init: RequestInit) => fetch(url, init));
  const random = options.random ?? Math.random;
  let running = false;
  let current: AbortController | null = null;
  let deadTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let stableTimer: ReturnType<typeof setTimeout> | undefined;
  let lastId: string | null = null;
  let failures = 0;
  let opens = 0;
  let status: SseStatus | null = null;

  const setStatus = (next: SseStatus) => {
    if (next === status) return;
    status = next;
    options.onStatus(next);
  };

  const clearTimers = () => {
    clearTimeout(deadTimer);
    clearTimeout(retryTimer);
    clearTimeout(stableTimer);
  };

  const scheduleRetry = () => {
    setStatus('reconnecting');
    const base = BACKOFF_MS[Math.min(failures, BACKOFF_MS.length - 1)] ?? 15_000;
    failures += 1;
    const wait = Math.round(base * (1 + (random() * 2 - 1) * JITTER));
    retryTimer = setTimeout(() => void connect(), wait);
  };

  const connect = async () => {
    const controller = new AbortController();
    current = controller;
    const armDead = () => {
      clearTimeout(deadTimer);
      deadTimer = setTimeout(() => {
        controller.abort();
      }, DEAD_STREAM_MS);
    };
    const headers: Record<string, string> = { Accept: 'text/event-stream', ...options.headers };
    const resumeFrom = lastId;
    if (resumeFrom !== null) headers['Last-Event-ID'] = resumeFrom;
    // Armed before the request: a proxy that accepts and never answers is a dead stream too.
    armDead();
    try {
      const response = await doFetch(options.url, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
        signal: controller.signal,
      });
      if (current !== controller) return;
      if (response.status === 401) {
        stop();
        options.onUnauthorized();
        return;
      }
      if (!response.ok || response.body === null) {
        void response.body?.cancel().catch(() => undefined);
      } else {
        opens += 1;
        setStatus('live');
        if (opens > 1) options.onReconnected({ resumed: resumeFrom !== null });
        armDead();
        clearTimeout(stableTimer);
        stableTimer = setTimeout(() => {
          failures = 0;
        }, STABLE_MS);
        const parser = createSseParser((message) => {
          if (message.id !== null) lastId = message.id;
          options.onMessage(message);
        });
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          armDead();
          parser.push(decoder.decode(value, { stream: true }));
        }
      }
    } catch {
      // Aborted (dead stream or stop), offline, or a callback threw: handled below.
    }
    if (running && current === controller) {
      clearTimeout(deadTimer);
      clearTimeout(stableTimer);
      // Whatever ended this attempt, its connection must not outlive it.
      controller.abort();
      scheduleRetry();
    }
  };

  function stop() {
    running = false;
    clearTimers();
    current?.abort();
    current = null;
  }

  return {
    start() {
      if (running) return;
      running = true;
      void connect();
    },
    stop,
    reconnectNow() {
      if (!running || status !== 'reconnecting') return;
      clearTimeout(retryTimer);
      void connect();
    },
  };
}
