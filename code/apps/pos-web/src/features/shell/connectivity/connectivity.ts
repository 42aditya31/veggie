import { useUiStore } from '../stores/ui-store';

/** Probe cadence (05 §C.12): every 3 s for the first 30 s, then every 10 s. */
export function nextProbeDelay(elapsedMs: number): number {
  return elapsedMs < 30_000 ? 3_000 : 10_000;
}

export interface ConnectivityDeps {
  /** `GET /meta`; resolves when the server answered. */
  probe(): Promise<void>;
  /** Invalidate queries, restart SSE, run one heartbeat. */
  onRecover(): void;
  now?: () => number;
}

/**
 * The "Can't reach the server" loop (05 §C.12, ADR-007). A failed user action or two failed
 * heartbeats report here; the overlay keeps every layer and store, and never resubmits a sale.
 */
export function createConnectivity(deps: ConnectivityDeps) {
  const now = deps.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let probing = false;

  const schedule = () => {
    const blocking = useUiStore.getState().blocking;
    if (blocking.kind !== 'connectivity') return;
    clearTimeout(timer);
    timer = setTimeout(() => void probeNow(), nextProbeDelay(now() - blocking.since));
  };

  async function probeNow(): Promise<void> {
    if (probing) return;
    probing = true;
    const ui = useUiStore.getState();
    ui.setProbing(true);
    try {
      await deps.probe();
      clearTimeout(timer);
      running = false;
      useUiStore.getState().hideConnectivity();
      deps.onRecover();
    } catch {
      useUiStore.getState().setProbing(false);
      schedule();
    } finally {
      probing = false;
    }
  }

  return {
    reportFailure(): void {
      useUiStore.getState().showConnectivity(now());
      if (running) return;
      running = true;
      void probeNow();
    },
    /** "Try again" / Enter: probe at once. */
    tryNow(): void {
      clearTimeout(timer);
      void probeNow();
    },
    stop(): void {
      clearTimeout(timer);
      running = false;
    },
  };
}

export type Connectivity = ReturnType<typeof createConnectivity>;
