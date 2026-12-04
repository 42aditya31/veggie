import { describe, expect, it } from 'vitest';

import { beforeOpenGap, GAP_WAIT_MS, unpairsDevices } from '@/modules/session/session-ender';

const rows = (...seqs: number[]) => seqs.map((seq) => ({ seq }));

describe('beforeOpenGap (review PR #2, F-03)', () => {
  it('passes rows with no gap', () => {
    expect(beforeOpenGap(10, rows(11, 12, 13), new Map(), 0)).toEqual(rows(11, 12, 13));
  });

  it('stops before a fresh gap and remembers when it was first seen', () => {
    const gaps = new Map<number, number>();
    expect(beforeOpenGap(10, rows(11, 13), gaps, 1_000)).toEqual(rows(11));
    expect(gaps.get(12)).toBe(1_000);
  });

  it('keeps waiting while the gap is younger than the wait', () => {
    const gaps = new Map([[12, 1_000]]);
    expect(beforeOpenGap(11, rows(13), gaps, 1_000 + GAP_WAIT_MS - 1)).toEqual([]);
  });

  it('gives up on a gap after the wait and forgets it', () => {
    const gaps = new Map([[12, 1_000]]);
    expect(beforeOpenGap(11, rows(13, 14), gaps, 1_000 + GAP_WAIT_MS)).toEqual(rows(13, 14));
    expect(gaps.size).toBe(0);
  });

  it('forgets a gap once the missing row arrives', () => {
    const gaps = new Map([[12, 1_000]]);
    expect(beforeOpenGap(11, rows(12, 13), gaps, 1_000)).toEqual(rows(12, 13));
    expect(gaps.size).toBe(0);
  });
});

describe('unpairsDevices (review PR #2, F-06)', () => {
  const updated = (changes: string[]) => ({
    type: 'terminal.updated',
    payload: { terminalCode: 'POS-01', changes, assignedCashierCode: null, locked: false },
  });
  it('is true for a device reset or a new pairing, false otherwise', () => {
    expect(unpairsDevices(updated(['device_epoch']))).toBe(true);
    expect(unpairsDevices({ type: 'terminal_device.paired', payload: {} })).toBe(true);
    expect(unpairsDevices(updated(['locked']))).toBe(false);
    expect(unpairsDevices({ type: 'terminal.updated', payload: { bad: true } })).toBe(false);
    expect(unpairsDevices({ type: 'bill.completed', payload: {} })).toBe(false);
  });
});
