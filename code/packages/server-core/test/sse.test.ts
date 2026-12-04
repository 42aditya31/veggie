import { afterEach, describe, expect, it, vi } from 'vitest';

import { SseHub, type SseHubOptions, sseMessage } from '../src';

interface Row {
  seq: number;
  type: string;
}

const AT = '2026-12-02T06:00:00.000Z';

function hubOver(rows: Row[], options: Partial<SseHubOptions<Row>> = {}) {
  const errors: unknown[] = [];
  const hub = new SseHub<Row>({
    heartbeatMs: 15_000,
    revalidateMs: 60_000,
    maxStreamsPerUser: 2,
    pageSize: 2,
    audience: (row) => row.type !== 'session.ended',
    loadSince: (after, limit) => Promise.resolve(rows.filter((r) => r.seq > after).slice(0, limit)),
    oldestSeq: () => Promise.resolve(rows[0]?.seq ?? null),
    latestSeq: () => Promise.resolve(rows.at(-1)?.seq ?? 0),
    toEnvelope: (row) => ({
      seq: row.seq,
      type: row.type,
      at: AT,
      entity: { type: 'test', id: String(row.seq) },
      payload: {},
    }),
    now: () => new Date(AT),
    onError: (error) => errors.push(error),
    ...options,
  });
  return { hub, errors };
}

/** A client that records what it is sent; `gone` makes its writes fail. */
function client(userId = 1, lastEventId: number | null = null, valid = true) {
  const state = { chunks: [] as string[], ended: false, gone: false };
  return {
    state,
    options: {
      userId,
      lastEventId,
      write: (chunk: string) => {
        state.chunks.push(chunk);
        return !state.gone;
      },
      end: () => {
        state.ended = true;
      },
      isValid: () => Promise.resolve(valid),
    },
  };
}

/** "seq type" of every event message received. */
const received = (chunks: string[]) =>
  chunks.flatMap((chunk) => {
    const match = /^id: (\d+)\nevent: (\S+)\n/.exec(chunk);
    return match ? [`${match[1] ?? ''} ${match[2] ?? ''}`] : [];
  });

const rowsUpTo = (n: number, type = 'expense.changed') =>
  Array.from({ length: n }, (_, i) => ({ seq: i + 1, type }));

afterEach(() => {
  vi.useRealTimers();
});

describe('sseMessage (13 §7)', () => {
  it('writes the id, event and data lines', () => {
    const envelope = {
      seq: 7,
      type: 'staff.changed',
      at: AT,
      entity: { type: 'e', id: '1' },
      payload: {},
    };
    expect(sseMessage(envelope)).toBe(
      `id: 7\nevent: staff.changed\ndata: ${JSON.stringify(envelope)}\n\n`,
    );
  });
});

describe('SseHub', () => {
  it('replays what came after Last-Event-ID, page by page, then sends new events', async () => {
    const rows = rowsUpTo(5);
    const { hub } = hubOver(rows);
    const c = client(1, 2);

    await hub.connect(c.options);
    await hub.pump();
    rows.push({ seq: 6, type: 'staff.changed' });
    await hub.pump();

    expect(received(c.state.chunks)).toEqual([
      '3 expense.changed',
      '4 expense.changed',
      '5 expense.changed',
      '6 staff.changed',
    ]);
  });

  it('gives a fresh stream only what comes next', async () => {
    const rows = rowsUpTo(3);
    const { hub } = hubOver(rows);
    const c = client();

    await hub.connect(c.options);
    await hub.pump();
    rows.push({ seq: 4, type: 'staff.changed' });
    await hub.pump();

    expect(received(c.state.chunks)).toEqual(['4 staff.changed']);
  });

  it('sends one resync.required when the replay is no longer possible', async () => {
    const rows = [
      { seq: 10, type: 'a' },
      { seq: 11, type: 'b' },
    ];
    for (const lastEventId of [5, 12]) {
      const { hub } = hubOver(rows);
      const c = client(1, lastEventId);
      await hub.connect(c.options);
      await hub.pump();
      expect(received(c.state.chunks)).toEqual(['11 resync.required']);
    }
    const { hub } = hubOver(rows);
    const c = client(1, 9);
    await hub.connect(c.options);
    await hub.pump();
    expect(received(c.state.chunks)).toEqual(['10 a', '11 b']);
  });

  it('skips events outside the audience without holding the stream back', async () => {
    const { hub } = hubOver([
      { seq: 1, type: 'a' },
      { seq: 2, type: 'session.ended' },
      { seq: 3, type: 'b' },
    ]);
    const c = client(1, 0);

    await hub.connect(c.options);
    await hub.pump();

    expect(received(c.state.chunks)).toEqual(['1 a', '3 b']);
  });

  it('keeps at most N streams per user, closing the oldest', async () => {
    const { hub } = hubOver(rowsUpTo(1));
    const [first, second, third, other] = [client(1), client(1), client(1), client(2)];

    for (const c of [first, second, other, third]) await hub.connect(c.options);

    expect(first.state.ended).toBe(true);
    expect([second.state.ended, third.state.ended, other.state.ended]).toEqual([
      false,
      false,
      false,
    ]);
    expect(hub.size).toBe(3);
  });

  it('pings, closes streams whose session ended, and closes everything on shutdown', async () => {
    const { hub } = hubOver([]);
    const [signedIn, signedOut] = [client(1, null, true), client(2, null, false)];
    await hub.connect(signedIn.options);
    await hub.connect(signedOut.options);

    hub.heartbeat();
    await hub.revalidate();

    expect(signedIn.state.chunks).toContain(': ping\n\n');
    expect(signedOut.state.ended).toBe(true);
    hub.closeAll();
    expect(signedIn.state.ended).toBe(true);
    expect(hub.size).toBe(0);
  });

  it('drops a stream whose client has gone, and one that is removed', async () => {
    const { hub } = hubOver([]);
    const [gone, leaving] = [client(1), client(2)];
    await hub.connect(gone.options);
    const remove = await hub.connect(leaving.options);

    gone.state.gone = true;
    hub.heartbeat();
    remove();

    expect(gone.state.ended).toBe(true);
    expect(hub.size).toBe(0);
  });

  it('delivers each event once when pumps overlap, and reports a failed read', async () => {
    const rows = rowsUpTo(3);
    let fail = true;
    const { hub, errors } = hubOver(rows, {
      loadSince: (after, limit) => {
        if (fail) {
          fail = false;
          return Promise.reject(new Error('database gone'));
        }
        return Promise.resolve(rows.filter((r) => r.seq > after).slice(0, limit));
      },
    });
    const c = client(1, 0);

    await hub.connect(c.options);
    await hub.pump();
    expect(errors).toHaveLength(1);
    await Promise.all([hub.pump(), hub.pump(), hub.pump()]);

    expect(received(c.state.chunks)).toEqual([
      '1 expense.changed',
      '2 expense.changed',
      '3 expense.changed',
    ]);
  });

  it('runs the heartbeat and session checks on timers once started', async () => {
    vi.useFakeTimers();
    const isValid = vi.fn(() => Promise.resolve(true));
    const { hub } = hubOver([]);
    const c = client();
    await hub.connect({ ...c.options, isValid });

    hub.start();
    await vi.advanceTimersByTimeAsync(60_000);
    hub.closeAll();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(c.state.chunks.filter((chunk) => chunk === ': ping\n\n')).toHaveLength(4);
    expect(isValid).toHaveBeenCalledTimes(1);
  });
});

describe('a reconnecting client', () => {
  it('is reported with how far back it starts', async () => {
    const onReplay = vi.fn();
    const { hub } = hubOver(rowsUpTo(10), { onReplay });

    await hub.connect(client(1, 4).options); // events 5 to 10
    await hub.connect(client(2, null).options); // a fresh stream replays nothing

    expect(onReplay.mock.calls).toEqual([[6]]);
    hub.closeAll();
  });
});

describe('a gap in the sequence (review F-03)', () => {
  // Event 3 belongs to a save that has not committed yet; 4 already has.
  const rows = () => [
    { seq: 1, type: 'a' },
    { seq: 2, type: 'a' },
    { seq: 4, type: 'a' },
  ];

  it('holds back what comes after the gap until the gap is filled', async () => {
    const stored = rows();
    const { hub } = hubOver(stored, { pageSize: 10, gapWaitMs: 2_000 });
    const c = client(1, 0);
    await hub.connect(c.options);
    await hub.pump();
    expect(received(c.state.chunks)).toEqual(['1 a', '2 a']);

    stored.splice(2, 0, { seq: 3, type: 'a' }); // the slow save commits
    await hub.pump();

    expect(received(c.state.chunks)).toEqual(['1 a', '2 a', '3 a', '4 a']);
    hub.closeAll();
  });

  it('moves on when the gap stays empty (a save that rolled back), after a short wait', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const { hub } = hubOver(rows(), { pageSize: 10, gapWaitMs: 2_000 });
    const c = client(1, 0);
    await hub.connect(c.options);
    await hub.pump();
    expect(received(c.state.chunks)).toEqual(['1 a', '2 a']);

    await vi.advanceTimersByTimeAsync(2_000); // the hub looks again by itself

    expect(received(c.state.chunks)).toEqual(['1 a', '2 a', '4 a']);
    hub.closeAll();
  });
});
