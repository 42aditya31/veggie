import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createHeartbeat, HEARTBEAT_MS } from './heartbeat';

const ok = (state: 'none' | 'active' | 'ended', extra = {}) => ({
  serverTime: '2026-12-05T10:00:00.000Z',
  minClientVersion: '2026.12.1',
  session: { state, ...extra },
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(send: () => Promise<ReturnType<typeof ok>>) {
  const deps = { send: vi.fn(send), onMinVersion: vi.fn(), onEnded: vi.fn(), onOffline: vi.fn() };
  return { deps, hb: createHeartbeat(deps) };
}

describe('heartbeat (05 §E.2, 06 §B.9)', () => {
  it('beats at start and every 20 s, and passes on minClientVersion', async () => {
    const { deps, hb } = setup(() => Promise.resolve(ok('active')));
    hb.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.send).toHaveBeenCalledTimes(1);
    expect(deps.onMinVersion).toHaveBeenCalledWith('2026.12.1');
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(HEARTBEAT_MS).toBe(20_000);
    expect(deps.send).toHaveBeenCalledTimes(2);
    hb.stop();
  });

  it('reports an ended session from the body', async () => {
    const { deps, hb } = setup(() =>
      Promise.resolve(
        ok('ended', { reason: 'terminal_locked', message: 'Counter locked from the back office' }),
      ),
    );
    hb.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.onEnded).toHaveBeenCalledWith(
      'terminal_locked',
      'Counter locked from the back office',
    );
    hb.stop();
  });

  it('shows the connectivity state after two failures in a row, not after one', async () => {
    let fail = true;
    const { deps, hb } = setup(() =>
      fail ? Promise.reject(new Error('net')) : Promise.resolve(ok('none')),
    );
    hb.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.onOffline).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(deps.onOffline).toHaveBeenCalledTimes(1);
    fail = false;
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    fail = true;
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(deps.onOffline).toHaveBeenCalledTimes(1);
    hb.stop();
  });

  it('beatNow runs one beat at once (after recovery)', async () => {
    const { deps, hb } = setup(() => Promise.resolve(ok('none')));
    hb.start();
    await vi.advanceTimersByTimeAsync(0);
    hb.beatNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.send).toHaveBeenCalledTimes(2);
    hb.stop();
  });
});
