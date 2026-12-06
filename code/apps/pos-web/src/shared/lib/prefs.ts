import { z } from 'zod';

/** The only client persistence (05 §B.5.6, §E.6): per-counter UI preferences. */
export const PREFS_KEY = 'vp.pos.prefs.v1';

const Prefs = z.object({ scaleEnabled: z.boolean(), soundsMuted: z.boolean() });
export type Prefs = z.infer<typeof Prefs>;

const DEFAULTS: Prefs = { scaleEnabled: true, soundsMuted: false };

export function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw === null) return DEFAULTS;
    const parsed = Prefs.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function writePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: the preference lasts until reload.
  }
}
