import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDemoScale } from './demo-scale';
import type { ScaleEvent } from './scale-adapter';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('DemoScale (05 §D.3, non-production)', () => {
  it('connects, then each weighing settles in 12 ticks of 90 ms on a 5 g target in 0.300–2.500 kg', async () => {
    const scale = createDemoScale(() => 0.5);
    const events: ScaleEvent[] = [];
    scale.subscribe((e) => events.push(e));
    await scale.connect({ interactive: false });
    expect(events).toContainEqual({ type: 'connection', connection: 'connected' });
    scale.markUnstable();
    vi.advanceTimersByTime(12 * 90);
    const readings = events.flatMap((e) => (e.type === 'reading' ? [e.reading] : []));
    expect(readings).toHaveLength(12);
    const last = readings.at(-1);
    expect(last?.stable).toBe(true);
    expect(readings.slice(0, -1).every((r) => !r.stable)).toBe(true);
    expect(last?.grossMilli).toBeGreaterThanOrEqual(300);
    expect(last?.grossMilli).toBeLessThanOrEqual(2500);
    expect((last?.grossMilli ?? 1) % 5).toBe(0);
    // It stops by itself (fixes B19's runaway timer).
    vi.advanceTimersByTime(5_000);
    expect(events.filter((e) => e.type === 'reading')).toHaveLength(12);
  });
});
