import { beforeEach, describe, expect, it } from 'vitest';

import { PREFS_KEY, readPrefs, writePrefs } from './prefs';

beforeEach(() => {
  localStorage.clear();
});

describe('persisted preferences (05 §B.5.6)', () => {
  it('defaults to scale on and sounds on', () => {
    expect(readPrefs()).toEqual({ scaleEnabled: true, soundsMuted: false });
  });

  it('round-trips under vp.pos.prefs.v1', () => {
    writePrefs({ scaleEnabled: false, soundsMuted: true });
    expect(PREFS_KEY).toBe('vp.pos.prefs.v1');
    expect(readPrefs()).toEqual({ scaleEnabled: false, soundsMuted: true });
  });

  it('falls back to the defaults on garbage', () => {
    localStorage.setItem(PREFS_KEY, '{"scaleEnabled":"yes"');
    expect(readPrefs()).toEqual({ scaleEnabled: true, soundsMuted: false });
    localStorage.setItem(PREFS_KEY, '{"scaleEnabled":"yes"}');
    expect(readPrefs()).toEqual({ scaleEnabled: true, soundsMuted: false });
  });
});
