import { env } from '@/config/env';

import { createManualScale } from './manual-scale';
import type { ScaleAdapter } from './scale-adapter';
import { useScaleStore } from './scale-store';
import { createWebSerialScale, type PortLike, type SerialLike } from './web-serial-scale';

let adapter: ScaleAdapter = createManualScale();

const hasSerial = (n: Navigator): n is Navigator & { serial: SerialLike } => 'serial' in n;

/** While settling, the readout changes at most this often; a steady change shows at once. */
const SETTLING_FRAME_MS = 100;

/**
 * Scales send 30+ lines a second. A settling weight redrawn that often is unreadable and makes
 * the weight modal flicker, so settling readings are coalesced (the newest wins). A change of
 * the steady flag, and any steady reading, goes through at once.
 */
export function throttleReadings(
  commit: (r: { grossMilli: number; stable: boolean }) => void,
  frameMs = SETTLING_FRAME_MS,
) {
  let last = -Infinity;
  let lastStable: boolean | null = null;
  let pending: { grossMilli: number; stable: boolean } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    if (pending === null) return;
    const r = pending;
    pending = null;
    last = performance.now();
    lastStable = r.stable;
    commit(r);
  };
  return (r: { grossMilli: number; stable: boolean }): void => {
    pending = r;
    const now = performance.now();
    if (r.stable || r.stable !== lastStable || now - last >= frameMs) {
      clearTimeout(timer);
      flush();
    } else {
      timer ??= setTimeout(flush, frameMs - (now - last));
    }
  };
}

/** The adapter chosen at start (05 §D.1). */
export const scaleAdapter = (): ScaleAdapter => adapter;

/**
 * Picks the adapter once and forwards its events into the scale store. The demo branch sits
 * behind an inlined MODE check, so Rollup drops it from production builds (05 §D.3).
 * Chrome and Edge on the counter PC have Web Serial; other browsers type weights (05 §D.1).
 */
export async function initScale(opts: { skipPort?: (p: PortLike) => boolean } = {}): Promise<void> {
  if (import.meta.env.MODE !== 'production' && env.VITE_ENABLE_DEMO_SCALE) {
    const { createDemoScale } = await import('./demo-scale');
    adapter = createDemoScale();
  } else if (hasSerial(navigator)) {
    adapter = createWebSerialScale(navigator.serial, opts);
  } else {
    adapter = createManualScale();
  }
  const store = useScaleStore.getState();
  const kind = adapter.kind;
  // At once: finding a granted port can take seconds (about 3 s seen on Windows Chrome).
  store.setConnection(adapter.supported ? 'connecting' : 'unsupported', kind);
  const commitReading = throttleReadings((r) => {
    useScaleStore.getState().setReading(r);
  });
  adapter.subscribe((e) => {
    const s = useScaleStore.getState();
    if (e.type === 'reading') commitReading(e.reading);
    else if (e.type === 'connection')
      s.setConnection(adapter.supported ? e.connection : 'unsupported', kind);
    else s.rawLine(e.line);
  });
  await adapter.connect({ interactive: false });
}
