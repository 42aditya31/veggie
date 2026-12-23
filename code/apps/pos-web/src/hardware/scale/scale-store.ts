import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

import { readPrefs, writePrefs } from '@/shared/lib/prefs';

/** Weighing scale state (05 §B.5.4). The store, not the adapter, owns on/off and tare (D.1). */
export type ScaleKind = 'webserial' | 'manual' | 'demo';
export type ScaleConnection = 'unsupported' | 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ScaleState {
  kind: ScaleKind;
  /** "Turn off · type weights" / "Turn on": a per-counter preference (05 §B.5.6). */
  enabled: boolean;
  connection: ScaleConnection;
  reading: { grossMilli: number; stable: boolean; at: number } | null;
  /** Kept across items of one bill; cleared at New bill and sign-in (PF-OQ-5). */
  tareMilli: number;
  /** Non-production builds only (12 §7). */
  lastRawLine: string | null;
}

export interface ScaleActions {
  setEnabled(on: boolean): void;
  toggleTare(): void;
  clearTare(): void;
  setReading(r: { grossMilli: number; stable: boolean }): void;
  /** "Weigh again": the next readings must qualify as steady again. */
  markUnstable(): void;
  setConnection(c: ScaleConnection, kind: ScaleKind): void;
  rawLine(line: string): void;
}

const initial = (): ScaleState => ({
  kind: 'manual',
  enabled: readPrefs().scaleEnabled,
  connection: 'unsupported',
  reading: null,
  tareMilli: 0,
  lastRawLine: null,
});

export const useScaleStore = create<ScaleState & ScaleActions>()(
  subscribeWithSelector((set, get) => ({
    ...initial(),
    setEnabled: (enabled) => {
      writePrefs({ ...readPrefs(), scaleEnabled: enabled });
      set({ enabled });
    },
    // Tare = the current gross, or back to 0 ([Confirmed] L558).
    toggleTare: () => {
      const { tareMilli, reading } = get();
      set({ tareMilli: tareMilli !== 0 ? 0 : Math.max(0, reading?.grossMilli ?? 0) });
    },
    clearTare: () => {
      set({ tareMilli: 0 });
    },
    setReading: (r) => {
      // Scales repeat the same line 30+ times a second: an unchanged reading re-renders nothing.
      const { reading } = get();
      if (reading?.grossMilli === r.grossMilli && reading.stable === r.stable) return;
      set({ reading: { ...r, at: performance.now() } });
    },
    markUnstable: () => {
      const { reading } = get();
      if (reading !== null) set({ reading: { ...reading, stable: false } });
    },
    setConnection: (connection, kind) => {
      set({ connection, kind });
    },
    rawLine: (lastRawLine) => {
      set({ lastRawLine });
    },
  })),
);

export const netMilli = (s: ScaleState): number =>
  Math.max(0, (s.reading?.grossMilli ?? 0) - s.tareMilli);

export function scaleStatus(s: ScaleState): 'EMPTY' | 'SETTLING' | 'STEADY' {
  if (netMilli(s) <= 0) return 'EMPTY';
  return s.reading?.stable === true ? 'STEADY' : 'SETTLING';
}

export const scaleReady = (s: ScaleState): boolean => s.enabled && s.connection === 'connected';

/** Tests only. */
export function resetScaleStore(): void {
  useScaleStore.setState(initial());
}
