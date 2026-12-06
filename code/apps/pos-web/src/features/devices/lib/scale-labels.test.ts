import { describe, expect, it } from 'vitest';

import { scaleChip, scaleRow } from './scale-labels';

const s = (over: Partial<Parameters<typeof scaleChip>[0]>) => ({
  kind: 'webserial' as const,
  enabled: true,
  connection: 'connected' as const,
  ...over,
});

describe('scale labels (05 §C.10.2)', () => {
  it('USB connected and on', () => {
    expect(scaleChip(s({}))).toEqual({ label: 'Scale · USB', ok: true });
    expect(scaleRow(s({}))).toBe('Connected over USB · weight comes in by itself');
  });

  it('on but not connected', () => {
    expect(scaleChip(s({ connection: 'disconnected' }))).toEqual({
      label: 'Scale not connected',
      ok: false,
    });
    expect(scaleRow(s({ connection: 'error' }))).toBe('Not connected · connect the scale over USB');
  });

  it('turned off', () => {
    expect(scaleChip(s({ enabled: false }))).toEqual({ label: 'Scale off', ok: false });
    expect(scaleRow(s({ enabled: false }))).toBe('Off · weights are typed by hand');
  });

  it('a browser without Web Serial', () => {
    expect(scaleChip(s({ kind: 'manual', connection: 'unsupported' }))).toEqual({
      label: 'Scale off',
      ok: false,
    });
    expect(scaleRow(s({ kind: 'manual', connection: 'unsupported' }))).toBe(
      'Off · weights are typed by hand',
    );
  });

  it('the demo scale (non-production builds)', () => {
    expect(scaleChip(s({ kind: 'demo' }))).toEqual({ label: 'Scale ready', ok: true });
    expect(scaleRow(s({ kind: 'demo' }))).toBe('Demo scale · connect the real one over USB');
  });

  it('shows the live net weight while the weight modal reads the scale', () => {
    expect(scaleChip(s({}), 1_235)).toEqual({ label: '1.235 kg', ok: true });
    expect(scaleChip(s({ kind: 'demo' }), 0)).toEqual({ label: '0.000 kg', ok: true });
  });

  it('ignores a live weight when the scale is not ready', () => {
    expect(scaleChip(s({ enabled: false }), 1_235)).toEqual({ label: 'Scale off', ok: false });
    expect(scaleChip(s({ connection: 'disconnected' }), 1_235).label).toBe('Scale not connected');
  });
});
