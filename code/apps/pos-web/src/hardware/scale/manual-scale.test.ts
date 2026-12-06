import { describe, expect, it, vi } from 'vitest';

import { createManualScale } from './manual-scale';

describe('ManualScale (05 §D.3)', () => {
  it('is unsupported, reports disconnected and never reads', async () => {
    const scale = createManualScale();
    const events = vi.fn();
    scale.subscribe(events);
    expect(scale.supported).toBe(false);
    expect(scale.kind).toBe('manual');
    await scale.connect({ interactive: true });
    expect(events).toHaveBeenCalledWith({ type: 'connection', connection: 'disconnected' });
    scale.markUnstable();
    expect(events).toHaveBeenCalledTimes(1);
  });
});
