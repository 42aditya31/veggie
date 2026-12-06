import type { QueryClient } from '@tanstack/react-query';

import { initScale } from '@/hardware/scale';

import { boot } from './boot';
import type { AppRuntime } from './runtime';

/**
 * Every start (05 §B.1): the bootstrap sequence and the scale. The scale needs no backend, so it
 * starts once here and is not tied to a re-boot after an outage.
 */
export function startApp(qc: QueryClient, rt: AppRuntime): void {
  void boot(qc, rt);
  void initScale();
}
