import { readPrefs } from '@/shared/lib/prefs';

/**
 * Feedback sounds (05 §C.11, PF-OQ-4) with the design's WebAudio parameters. The AudioContext is
 * created lazily (autoplay policy) and every failure is silent: a sound is never worth an error.
 */
export type SoundName = 'tick' | 'chime' | 'bop';

let context: AudioContext | null = null;

function tone(
  ctx: AudioContext,
  type: OscillatorType,
  hz: number,
  ms: number,
  gain: number,
  at: number,
) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.value = hz;
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
  osc.connect(amp).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + ms / 1000);
}

export function playSound(name: SoundName): void {
  if (readPrefs().soundsMuted) return;
  try {
    context ??= new AudioContext();
    const t = context.currentTime;
    if (name === 'tick') tone(context, 'sine', 1800, 30, 0.04, t);
    else if (name === 'bop') tone(context, 'triangle', 180, 160, 0.2, t);
    else {
      tone(context, 'sine', 880, 140, 0.12, t);
      tone(context, 'sine', 1320, 220, 0.14, t + 0.14);
    }
  } catch {
    // No audio device or blocked: stay silent.
  }
}
