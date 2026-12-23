import { describe, expect, it, vi } from 'vitest';

import { throttleReadings } from './use-scale';

describe('scale readings to the store', () => {
  it('coalesces settling readings to one per frame, newest wins; steady goes at once', () => {
    vi.useFakeTimers();
    const commits: { grossMilli: number; stable: boolean }[] = [];
    const push = throttleReadings((r) => commits.push(r), 100);
    push({ grossMilli: 100, stable: false });
    push({ grossMilli: 300, stable: false });
    push({ grossMilli: 500, stable: false });
    expect(commits).toEqual([{ grossMilli: 100, stable: false }]);
    vi.advanceTimersByTime(100);
    expect(commits.at(-1)).toEqual({ grossMilli: 500, stable: false });
    push({ grossMilli: 590, stable: true });
    expect(commits.at(-1)).toEqual({ grossMilli: 590, stable: true });
    expect(commits).toHaveLength(3);
    vi.useRealTimers();
  });
});
