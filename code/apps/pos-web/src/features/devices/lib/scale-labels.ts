import { formatWeight3, type ScaleState } from '@/hardware/scale';

type Labels = Pick<ScaleState, 'kind' | 'enabled' | 'connection'>;

/**
 * The top-bar chip (05 §C.10.2). The demo's "Scale ready" belongs to non-production builds only.
 * `liveNetMilli` is given while the weight modal reads the scale: the chip then shows "1.235 kg".
 */
export function scaleChip(s: Labels, liveNetMilli?: number): { label: string; ok: boolean } {
  if (s.connection === 'unsupported' || !s.enabled) return { label: 'Scale off', ok: false };
  if (s.connection !== 'connected') return { label: 'Scale not connected', ok: false };
  if (liveNetMilli !== undefined) return { label: `${formatWeight3(liveNetMilli)} kg`, ok: true };
  return { label: s.kind === 'demo' ? 'Scale ready' : 'Scale · USB', ok: true };
}

/** The status line of the scale row in Counter devices (05 §C.10.2). */
export function scaleRow(s: Labels): string {
  if (s.connection === 'unsupported' || !s.enabled) return 'Off · weights are typed by hand';
  if (s.connection !== 'connected') return 'Not connected · connect the scale over USB';
  return s.kind === 'demo'
    ? 'Demo scale · connect the real one over USB'
    : 'Connected over USB · weight comes in by itself';
}
