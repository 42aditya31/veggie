import { env } from '@/config/env';

import { createManualScale } from './manual-scale';
import type { ScaleAdapter } from './scale-adapter';
import { useScaleStore } from './scale-store';
import { createWebSerialScale, type SerialLike } from './web-serial-scale';

let adapter: ScaleAdapter = createManualScale();

const hasSerial = (n: Navigator): n is Navigator & { serial: SerialLike } => 'serial' in n;

/** The adapter chosen at start (05 §D.1). */
export const scaleAdapter = (): ScaleAdapter => adapter;

/**
 * Picks the adapter once and forwards its events into the scale store. The demo branch sits
 * behind an inlined MODE check, so Rollup drops it from production builds (05 §D.3).
 * Chrome and Edge on the counter PC have Web Serial; other browsers type weights (05 §D.1).
 */
export async function initScale(): Promise<void> {
  if (import.meta.env.MODE !== 'production' && env.VITE_ENABLE_DEMO_SCALE) {
    const { createDemoScale } = await import('./demo-scale');
    adapter = createDemoScale();
  } else if (hasSerial(navigator)) {
    adapter = createWebSerialScale(navigator.serial);
  } else {
    adapter = createManualScale();
  }
  const store = useScaleStore.getState();
  const kind = adapter.kind;
  // At once: finding a granted port can take seconds (about 3 s seen on Windows Chrome).
  store.setConnection(adapter.supported ? 'connecting' : 'unsupported', kind);
  adapter.subscribe((e) => {
    const s = useScaleStore.getState();
    if (e.type === 'reading') s.setReading(e.reading);
    else if (e.type === 'connection')
      s.setConnection(adapter.supported ? e.connection : 'unsupported', kind);
    else s.rawLine(e.line);
  });
  await adapter.connect({ interactive: false });
}
