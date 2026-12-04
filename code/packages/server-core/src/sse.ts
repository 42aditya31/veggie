import { RESYNC_REQUIRED, type SseEnvelope } from '@vp/api-core';

/** One open stream, as the route registers it with the hub. */
export interface SseClient {
  /** Whose stream: a new one beyond `maxStreamsPerUser` closes that user's oldest. */
  userId: number;
  /** From `Last-Event-ID`: events after it are replayed. Null for a fresh stream. */
  lastEventId: number | null;
  /** Writes to the response; `false` means the client has gone. */
  write: (chunk: string) => boolean;
  /** Ends the response. */
  end: () => void;
  /** Whether the session behind the stream still holds (checked every `revalidateMs`). */
  isValid: () => Promise<boolean>;
}

export interface SseHubOptions<Row extends { seq: number }> {
  /** `: ping` comments keep proxies open and let clients spot a dead stream (13 §7). */
  heartbeatMs: number;
  revalidateMs: number;
  maxStreamsPerUser: number;
  /** Stored events read per query when replaying or catching up. */
  pageSize: number;
  /** Which stored events this stream's audience receives. */
  audience: (row: Row) => boolean;
  loadSince: (afterSeq: number, limit: number) => Promise<Row[]>;
  oldestSeq: () => Promise<number | null>;
  latestSeq: () => Promise<number>;
  toEnvelope: (row: Row) => SseEnvelope;
  now: () => Date;
  onError: (error: unknown) => void;
  /** A client reconnected this many events back (at most: sequence numbers can skip). */
  onReplay?: (events: number) => void;
  /**
   * How long a missing sequence number may hold back the events after it. A save takes its
   * number when it writes the event and is seen only when it commits, so a later number can show
   * first; a number that stays missing this long belonged to a save that rolled back. Default 2 s.
   */
  gapWaitMs?: number;
}

interface Stream extends SseClient {
  /** The last event sequence this stream has been brought past (sent or filtered out). */
  delivered: number;
}

/** One SSE message: `id`, `event` and `data` lines (13 §7). */
export function sseMessage(envelope: SseEnvelope): string {
  return `id: ${String(envelope.seq)}\nevent: ${envelope.type}\ndata: ${JSON.stringify(envelope)}\n\n`;
}

/**
 * Server-sent event streams over the outbox (02 §10, 13 §7): each stream follows the stored
 * events by sequence, so a notification is only a wake-up and a reconnecting client gets what
 * it missed. Both backends use it with their own audience.
 */
export class SseHub<Row extends { seq: number }> {
  readonly #options: SseHubOptions<Row>;
  readonly #streams = new Set<Stream>();
  #timers: NodeJS.Timeout[] = [];
  #pumping: Promise<void> | null = null;
  /** Pump calls so far; a running pump passes again until it has served the latest. */
  #requested = 0;
  /** Missing sequence numbers, with when each was first seen missing (Date.now()). */
  readonly #gaps = new Map<number, number>();
  #gapRetry: NodeJS.Timeout | null = null;

  constructor(options: SseHubOptions<Row>) {
    this.#options = options;
  }

  /** Open streams. */
  get size(): number {
    return this.#streams.size;
  }

  /** Starts the heartbeat and the session checks; `closeAll` stops them. */
  start(): void {
    if (this.#timers.length > 0) return;
    this.#timers = [
      setInterval(() => {
        this.heartbeat();
      }, this.#options.heartbeatMs),
      setInterval(() => {
        void this.revalidate();
      }, this.#options.revalidateMs),
    ];
    for (const timer of this.#timers) timer.unref();
  }

  /**
   * Adds a stream. With `lastEventId` it replays what came after; when that is no longer
   * possible (older than the oldest stored event, or ahead of the newest) it sends one
   * `resync.required` and continues live. Returns the function that removes the stream.
   */
  async connect(client: SseClient): Promise<() => void> {
    const latest = await this.#options.latestSeq();
    let delivered = latest;
    if (client.lastEventId !== null) {
      const oldest = await this.#options.oldestSeq();
      const lost =
        client.lastEventId > latest || (oldest !== null && client.lastEventId < oldest - 1);
      if (lost) {
        client.write(
          sseMessage({
            seq: latest,
            type: RESYNC_REQUIRED,
            at: this.#options.now().toISOString(),
            entity: { type: 'stream', id: '' },
            payload: {},
          }),
        );
      } else {
        delivered = client.lastEventId;
        this.#options.onReplay?.(latest - delivered);
      }
    }
    const theirs = [...this.#streams].filter((s) => s.userId === client.userId);
    const excess = theirs.length - this.#options.maxStreamsPerUser + 1;
    for (const oldest of theirs.slice(0, Math.max(0, excess))) this.#close(oldest);
    const stream: Stream = { ...client, delivered };
    this.#streams.add(stream);
    void this.pump();
    return () => {
      this.#streams.delete(stream);
    };
  }

  /**
   * Brings every stream up to the newest stored event. Calls made while a pump runs are folded
   * into one more pass, so nothing is missed and nothing is read twice at the same time.
   */
  pump(): Promise<void> {
    this.#requested += 1;
    if (this.#pumping) return this.#pumping;
    const run = async (): Promise<void> => {
      try {
        let served: number;
        do {
          served = this.#requested;
          await this.#drain();
        } while (served !== this.#requested);
      } catch (error) {
        this.#options.onError(error);
      } finally {
        this.#pumping = null;
      }
    };
    this.#pumping = run();
    return this.#pumping;
  }

  heartbeat(): void {
    for (const stream of [...this.#streams]) this.#send(stream, ': ping\n\n');
  }

  /** Closes the streams whose session has ended; their next request gets 401. */
  async revalidate(): Promise<void> {
    for (const stream of [...this.#streams]) {
      try {
        if (!(await stream.isValid())) this.#close(stream);
      } catch (error) {
        this.#options.onError(error);
      }
    }
  }

  /** Ends every stream and stops the timers (on shutdown). */
  closeAll(): void {
    for (const timer of this.#timers) clearInterval(timer);
    this.#timers = [];
    if (this.#gapRetry) clearTimeout(this.#gapRetry);
    this.#gapRetry = null;
    for (const stream of [...this.#streams]) this.#close(stream);
  }

  async #drain(): Promise<void> {
    for (;;) {
      if (this.#streams.size === 0) return;
      const from = Math.min(...[...this.#streams].map((s) => s.delivered));
      const loaded = await this.#options.loadSince(from, this.#options.pageSize);
      const rows = this.#beforeOpenGap(from, loaded);
      for (const row of rows) {
        const message = this.#options.audience(row)
          ? sseMessage(this.#options.toEnvelope(row))
          : null;
        for (const stream of [...this.#streams]) {
          if (stream.delivered >= row.seq) continue;
          stream.delivered = row.seq;
          if (message !== null) this.#send(stream, message);
        }
      }
      if (rows.length < loaded.length || loaded.length < this.#options.pageSize) return;
    }
  }

  /**
   * The rows up to the first sequence number that is missing but may still come (review F-03).
   * A number missing for `gapWaitMs` is given up on; while one is open, the hub looks again then.
   */
  #beforeOpenGap(from: number, rows: readonly Row[]): readonly Row[] {
    const waitMs = this.#options.gapWaitMs ?? 2_000;
    const now = Date.now();
    let expected = from + 1;
    for (const [index, row] of rows.entries()) {
      for (let seq = expected; seq < row.seq; seq += 1) {
        const since = this.#gaps.get(seq) ?? now;
        this.#gaps.set(seq, since);
        if (now - since < waitMs) {
          this.#lookAgainIn(waitMs - (now - since));
          return rows.slice(0, index);
        }
      }
      for (let seq = expected; seq <= row.seq; seq += 1) this.#gaps.delete(seq);
      expected = row.seq + 1;
    }
    return rows;
  }

  #lookAgainIn(ms: number): void {
    if (this.#gapRetry) return;
    this.#gapRetry = setTimeout(() => {
      this.#gapRetry = null;
      void this.pump();
    }, ms);
    this.#gapRetry.unref();
  }

  #send(stream: Stream, chunk: string): void {
    let open: boolean;
    try {
      open = stream.write(chunk);
    } catch {
      open = false;
    }
    if (!open) this.#close(stream);
  }

  #close(stream: Stream): void {
    this.#streams.delete(stream);
    try {
      stream.end();
    } catch {
      // Already gone.
    }
  }
}
