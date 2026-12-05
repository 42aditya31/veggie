import { env } from '@/config/env';

import { createManualScale } from './manual-scale';
import type { ScaleAdapter } from './scale-adapter';
import { useScaleStore } from './scale-store';

let adapter: ScaleAdapter = createManualScale();

/** The adapter chosen at start (05 §D.1). */
export const scaleAdapter = (): ScaleAdapter => adapter;

/**
 * Picks the adapter once and forwards its events into the scale store. The demo branch sits
 * behind an inlined MODE check, so Rollup drops it from production builds (05 §D.3).
 * `WebSerialScale` arrives in M5; until then browsers with Web Serial use typed weights too.
 */
export async function initScale(): Promise<void> {
  if (import.meta.env.MODE !== 'production' && env.VITE_ENABLE_DEMO_SCALE) {
    const { createDemoScale } = await import('./demo-scale');
    adapter = createDemoScale();
  } else {
    adapter = createManualScale();
  }
  const store = useScaleStore.getState();
  const kind = adapter.kind;
  if (!adapter.supported) store.setConnection('unsupported', kind);
  adapter.subscribe((e) => {
    const s = useScaleStore.getState();
    if (e.type === 'reading') s.setReading(e.reading);
    else if (e.type === 'connection')
      s.setConnection(adapter.supported ? e.connection : 'unsupported', kind);
    else s.rawLine(e.line);
  });
  await adapter.connect({ interactive: false });
}
