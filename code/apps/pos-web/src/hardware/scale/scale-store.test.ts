import { beforeEach, describe, expect, it } from 'vitest';

import { readPrefs } from '@/shared/lib/prefs';

import { netMilli, resetScaleStore, scaleReady, scaleStatus, useScaleStore } from './scale-store';

const scale = () => useScaleStore.getState();

beforeEach(() => {
  localStorage.clear();
  resetScaleStore();
});

describe('scale store (05 §B.5.4)', () => {
  it('derives net weight, status and readiness', () => {
    scale().setConnection('connected', 'demo');
    expect(scaleReady(scale())).toBe(true);
    expect(scaleStatus(scale())).toBe('EMPTY');
    scale().setReading({ grossMilli: 1355, stable: false });
    expect(scaleStatus(scale())).toBe('SETTLING');
    scale().setReading({ grossMilli: 1355, stable: true });
    expect(scaleStatus(scale())).toBe('STEADY');
    scale().toggleTare();
    expect(scale().tareMilli).toBe(1355);
    expect(netMilli(scale())).toBe(0);
    scale().toggleTare();
    expect(scale().tareMilli).toBe(0);
  });

  it('never shows a negative net weight', () => {
    scale().setReading({ grossMilli: -4, stable: true });
    expect(netMilli(scale())).toBe(0);
  });

  it('is not ready when turned off, and keeps that choice per counter (05 §B.5.6)', () => {
    scale().setConnection('connected', 'webserial');
    scale().setEnabled(false);
    expect(scaleReady(scale())).toBe(false);
    expect(readPrefs().scaleEnabled).toBe(false);
  });

  it('markUnstable makes the current reading unstable; clearTare zeroes the tare', () => {
    scale().setReading({ grossMilli: 500, stable: true });
    scale().toggleTare();
    scale().markUnstable();
    expect(scale().reading?.stable).toBe(false);
    scale().clearTare();
    expect(scale().tareMilli).toBe(0);
  });
});
