import { lazy } from 'react';

export { DeviceChips } from './components/DeviceChips';

/** Counter devices loads on first open (05 §B.13.4). */
export const DevicesPopover = lazy(() => import('./components/DevicesPopover'));
