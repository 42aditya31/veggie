/** What `OutboxListener` needs from a database connection (a `pg.Client` fits). */
export interface ListenConnection {
  query(text: string): Promise<unknown>;
  on(
    event: 'notification',
    listener: (message: { channel: string; payload?: string | undefined }) => void,
  ): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'end', listener: () => void): unknown;
  end(): Promise<void>;
}

export interface OutboxListenerOptions {
  /** Opens a connection of its own, outside the pool (`connectListener` in @vp/database). */
  connect: () => Promise<ListenConnection>;
  /** The NOTIFY channel, e.g. `vp_events` (14 §5.1). */
  channel: string;
  /** Called for each notification, and once after every (re)connect to catch up. */
  onNotify: () => void;
  onError: (error: unknown) => void;
  /** Wait before trying again after a failed or dropped connection. */
  retryMs: number;
}

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

/**
 * `LISTEN` on the outbox channel (04 §B.9): a notification only says "there is something new";
 * the hub then reads the rows by sequence. A dropped connection is reopened after `retryMs`.
 */
export class OutboxListener {
  readonly #options: OutboxListenerOptions;
  #connection: ListenConnection | null = null;
  #retry: NodeJS.Timeout | null = null;
  #stopped = true;

  constructor(options: OutboxListenerOptions) {
    if (!IDENTIFIER.test(options.channel)) {
      throw new Error(`"${options.channel}" is not a plain channel name`);
    }
    this.#options = options;
  }

  get listening(): boolean {
    return this.#connection !== null;
  }

  /** Connects and listens; a failure is reported and retried, never thrown. */
  async start(): Promise<void> {
    this.#stopped = false;
    await this.#open();
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    if (this.#retry) clearTimeout(this.#retry);
    this.#retry = null;
    const connection = this.#connection;
    this.#connection = null;
    if (connection) await connection.end();
  }

  async #open(): Promise<void> {
    let connection: ListenConnection | null = null;
    try {
      connection = await this.#options.connect();
      const opened = connection;
      opened.on('notification', (message) => {
        if (message.channel === this.#options.channel) this.#options.onNotify();
      });
      opened.on('error', (error) => {
        this.#options.onError(error);
        this.#drop(opened);
      });
      opened.on('end', () => {
        this.#drop(opened);
      });
      await opened.query(`LISTEN ${this.#options.channel}`);
      if (this.#stopped) {
        await opened.end();
        return;
      }
      this.#connection = opened;
      this.#options.onNotify();
    } catch (error) {
      this.#options.onError(error);
      await connection?.end().catch(() => undefined);
      this.#schedule();
    }
  }

  #drop(connection: ListenConnection): void {
    if (this.#connection !== connection) return;
    this.#connection = null;
    void connection.end().catch(() => undefined);
    this.#schedule();
  }

  #schedule(): void {
    if (this.#stopped || this.#retry) return;
    this.#retry = setTimeout(() => {
      this.#retry = null;
      void this.#open();
    }, this.#options.retryMs);
    this.#retry.unref();
  }
}
