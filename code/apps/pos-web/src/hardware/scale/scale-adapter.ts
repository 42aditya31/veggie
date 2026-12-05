/** The weighing scale boundary (05 §D.1, ADR-009): features never touch hardware APIs. */
export interface ScaleReading {
  /** Integer milli-kg. */
  grossMilli: number;
  stable: boolean;
  /** `performance.now()`. */
  at: number;
}

export type ScaleEvent =
  | { type: 'reading'; reading: ScaleReading }
  | { type: 'connection'; connection: 'disconnected' | 'connecting' | 'connected' | 'error' }
  /** Non-production builds only. */
  | { type: 'rawLine'; line: string };

export interface ScaleAdapter {
  readonly kind: 'webserial' | 'manual' | 'demo';
  /** False → "Off · weights are typed by hand". */
  readonly supported: boolean;
  /** `interactive` = from a user gesture (a port picker is allowed). */
  connect(opts: { interactive: boolean }): Promise<void>;
  disconnect(opts: { forget: boolean }): Promise<void>;
  /** "Weigh again" (R). */
  markUnstable(): void;
  subscribe(listener: (e: ScaleEvent) => void): () => void;
}

/** A tiny listener set shared by the adapters. */
export function createEmitter() {
  const listeners = new Set<(e: ScaleEvent) => void>();
  return {
    emit: (e: ScaleEvent): void => {
      for (const l of listeners) l(e);
    },
    subscribe: (listener: (e: ScaleEvent) => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
