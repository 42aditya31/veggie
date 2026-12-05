import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sessionEvents } from '@/shared/api';

import { draftsStore } from './drafts-store';

beforeEach(() => {
  draftsStore.clear();
});

describe('draftsStore (drafts survive search, category and navigation — D3)', () => {
  it('keeps one draft per product and notifies subscribers', () => {
    const listener = vi.fn();
    const stop = draftsStore.subscribe(listener);
    draftsStore.set(1, 7, '30');
    draftsStore.set(1, 8, '12');
    expect(draftsStore.draftsFor(1)).toEqual({ 7: '30', 8: '12' });
    draftsStore.set(1, 7, '');
    expect(draftsStore.draftsFor(1)).toEqual({ 8: '12' });
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
  });

  it('never shows one user the drafts of another', () => {
    draftsStore.set(1, 7, '30');
    expect(draftsStore.draftsFor(2)).toEqual({});
    draftsStore.set(2, 9, '5');
    expect(draftsStore.draftsFor(2)).toEqual({ 9: '5' });
    expect(draftsStore.draftsFor(1)).toEqual({});
  });

  it('removes saved products and clears all', () => {
    draftsStore.set(1, 7, '30');
    draftsStore.set(1, 8, '12');
    draftsStore.remove([7]);
    expect(draftsStore.draftsFor(1)).toEqual({ 8: '12' });
    draftsStore.clear();
    expect(draftsStore.draftsFor(1)).toEqual({});
  });

  it('returns the same object while nothing changed (stable snapshot)', () => {
    draftsStore.set(1, 7, '30');
    expect(draftsStore.draftsFor(1)).toBe(draftsStore.draftsFor(1));
  });

  it('forgets every draft when the user signs out (03 B.7)', () => {
    draftsStore.set(1, 7, '30');
    sessionEvents.emit('signedOut');
    expect(draftsStore.draftsFor(1)).toEqual({});
  });
});
