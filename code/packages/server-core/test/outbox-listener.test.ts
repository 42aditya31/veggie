import { EventEmitter } from 'node:events';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { OutboxListener, type OutboxListenerOptions } from '../src';

class FakeConnection extends EventEmitter {
  readonly queries: string[] = [];
  ended = false;

  query(text: string): Promise<void> {
    this.queries.push(text);
    return Promise.resolve();
  }

  end(): Promise<void> {
    this.ended = true;
    return Promise.resolve();
  }
}

function listenerWith(connect: OutboxListenerOptions['connect']) {
  const onNotify = vi.fn();
  const onError = vi.fn();
  const listener = new OutboxListener({
    connect,
    channel: 'vp_events',
    onNotify,
    onError,
    retryMs: 1_000,
  });
  return { listener, onNotify, onError };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('OutboxListener (04 §B.9)', () => {
  it('listens, catches up once connected, and passes on its channel’s notifications', async () => {
    const connection = new FakeConnection();
    const { listener, onNotify } = listenerWith(() => Promise.resolve(connection));

    await listener.start();
    connection.emit('notification', { channel: 'vp_events', payload: '42' });
    connection.emit('notification', { channel: 'other', payload: '43' });

    expect(connection.queries).toEqual(['LISTEN vp_events']);
    expect(listener.listening).toBe(true);
    expect(onNotify).toHaveBeenCalledTimes(2);
    await listener.stop();
    expect(connection.ended).toBe(true);
  });

  it('reopens a dropped connection after the retry wait, and catches up again', async () => {
    vi.useFakeTimers();
    const connections = [new FakeConnection(), new FakeConnection()];
    let next = 0;
    const { listener, onNotify, onError } = listenerWith(() => {
      const connection = connections[next++];
      return connection ? Promise.resolve(connection) : Promise.reject(new Error('no more'));
    });
    await listener.start();

    connections[0]?.emit('error', new Error('connection reset'));
    expect(listener.listening).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(connections[1]?.queries).toEqual(['LISTEN vp_events']);
    expect(listener.listening).toBe(true);
    expect(onNotify).toHaveBeenCalledTimes(2);
    await listener.stop();
  });

  it('keeps trying when it cannot connect, until stopped', async () => {
    vi.useFakeTimers();
    const connect = vi.fn(() => Promise.reject(new Error('database down')));
    const { listener, onError } = listenerWith(connect);

    await listener.start();
    await vi.advanceTimersByTimeAsync(2_000);
    await listener.stop();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(connect).toHaveBeenCalledTimes(3);
    expect(onError).toHaveBeenCalledTimes(3);
  });

  it('refuses a channel name that is not a plain identifier', () => {
    expect(
      () =>
        new OutboxListener({
          connect: () => Promise.resolve(new FakeConnection()),
          channel: 'vp_events; drop table x',
          onNotify: () => undefined,
          onError: () => undefined,
          retryMs: 1_000,
        }),
    ).toThrow(/plain channel name/);
  });
});
