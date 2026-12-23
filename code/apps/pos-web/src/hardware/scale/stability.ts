/** Readings within this of the newest count as the same weight: 0.002 kg ([Confirmed] "< 2 g"). */
const TOLERANCE_MILLI = 2;
/** At least this many readings… */
const MIN_READINGS = 3;
/**
 * …covering at least this long. Scales send 30+ lines a second and repeat each value several
 * times, so "3 readings" alone came true while the weight was still moving: the status flashed
 * SETTLING ↔ STEADY and the Add button grey ↔ green while an item was put on or taken off
 * (counter video 14-12-2026).
 */
export const STEADY_MS = 500;
/**
 * Once steady, the weight is held until a reading moves this far from it: the last digit
 * jitters by 1–2 g, and without a hold the status and the number flickered.
 */
const HOLD_MILLI = 5;
/** A new steady weight replaces the held one only from this far: 1–2 g of jitter never does. */
const REANCHOR_MILLI = 3;

export interface Steadiness {
  /** The weight to show: the held steady weight while the jitter stays inside the hold band. */
  grossMilli: number;
  stable: boolean;
}

/**
 * Steadiness (05 §D.2): the scale's ST token, or every reading of the last 0.5 s (at least 3)
 * within 2 g of the newest. A steady weight is then held through small jitter (< 5 g).
 * `reset()` is "Weigh again": the readings must qualify again.
 */
export function createStability() {
  let samples: { g: number; at: number }[] = [];
  let firstAt: number | null = null;
  let held: number | null = null;
  return {
    push(grossMilli: number, hasStToken: boolean, now: number = performance.now()): Steadiness {
      firstAt ??= now;
      samples = [...samples, { g: grossMilli, at: now }].filter((s) => s.at >= now - STEADY_MS);
      const steadyNow =
        hasStToken ||
        (now - firstAt >= STEADY_MS &&
          samples.length >= MIN_READINGS &&
          samples.every((s) => Math.abs(s.g - grossMilli) < TOLERANCE_MILLI));
      if (steadyNow) {
        // A steady window inside the jitter (590 → 592) keeps the shown weight still.
        if (held === null || Math.abs(grossMilli - held) >= REANCHOR_MILLI) held = grossMilli;
        return { grossMilli: held, stable: true };
      }
      if (held !== null && Math.abs(grossMilli - held) < HOLD_MILLI) {
        return { grossMilli: held, stable: true };
      }
      held = null;
      return { grossMilli, stable: false };
    },
    reset(): void {
      samples = [];
      firstAt = null;
      held = null;
    },
  };
}
