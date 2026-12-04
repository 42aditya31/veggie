import { describe, expect, it, vi } from 'vitest';

import { captureLogs } from '../test/helpers/log-capture';
import { shutDown } from './shutdown';

/** The parts a shutdown stops, noting the order; `close` can be made to hang or fail. */
function parts(close: () => Promise<void> = () => Promise.resolve()) {
  const order: string[] = [];
  const logs = captureLogs();
  const step = (name: string, work: () => Promise<void> = () => Promise.resolve()) =>
    vi.fn(async () => {
      await work();
      order.push(name);
    });
  return {
    order,
    logs,
    deps: {
      app: { close: step('requests', close) },
      jobs: { stop: step('jobs') },
      db: { destroy: step('pool') },
      logger: logs.logger,
    },
  };
}

describe('shutDown (04 §G)', () => {
  it('stops requests and jobs, then closes the database pool', async () => {
    const { order, deps } = parts();

    expect(await shutDown(deps)).toBe(0);

    expect(order.slice(0, 2).sort()).toEqual(['jobs', 'requests']);
    expect(order[2]).toBe('pool');
  });

  it('gives open requests 10 seconds, then stops anyway', async () => {
    vi.useFakeTimers();
    try {
      const { logs, deps } = parts(() => new Promise(() => undefined));
      const code = shutDown(deps);

      await vi.advanceTimersByTimeAsync(9_999);
      expect(logs.entries()).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);

      expect(await code).toBe(1);
      expect(logs.entries()).toMatchObject([
        { level: 50, msg: 'shutdown took too long; stopping now' },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports a failed shutdown', async () => {
    const { logs, deps } = parts(() => Promise.reject(new Error('cannot close')));

    expect(await shutDown(deps)).toBe(1);

    expect(logs.entries()).toMatchObject([{ level: 50, msg: 'shutdown failed' }]);
  });
});
