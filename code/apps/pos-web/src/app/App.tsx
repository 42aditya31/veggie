import { Canvas, ConnectivityOverlay, ToastHost, useGlobalKeys } from '@/features/shell';

import { PrintPreview } from './PrintPreview';
import { ScreenHost } from './ScreenHost';
import { useUpdateWatch } from './use-update-watch';

/**
 * One fixed canvas, no URL router (ADR-008, 05 §B.4): the screen layer, the toast and the blocking
 * connectivity layer. Overlays of the billing screen render inside it.
 */
export function App() {
  useGlobalKeys();
  useUpdateWatch();
  return (
    <Canvas>
      <ScreenHost />
      <ToastHost />
      <PrintPreview />
      <ConnectivityOverlay />
    </Canvas>
  );
}
