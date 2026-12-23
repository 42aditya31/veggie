import { z } from 'zod';

/** The only client persistence (05 §B.5.6, §E.6): per-counter UI preferences. */
export const PREFS_KEY = 'vp.pos.prefs.v1';

/**
 * The serial (Bluetooth / USB-serial) bill printer this counter uses, as Web Serial `getInfo()`
 * describes it. A Bluetooth port has no USB ids, so `{}` means "the Bluetooth printer".
 */
const SerialPrinterPort = z.object({
  usbVendorId: z.number().int().optional(),
  usbProductId: z.number().int().optional(),
});
export type SerialPrinterPort = z.infer<typeof SerialPrinterPort>;

const Prefs = z.object({
  scaleEnabled: z.boolean(),
  soundsMuted: z.boolean(),
  /** Set = bills print as ESC/POS straight to this port, not through Windows printing. */
  serialPrinter: SerialPrinterPort.optional(),
});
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
