import { createContext, use } from 'react';

/**
 * App-wide services built once by the App (`app/runtime.ts`) and handed to screens, so features
 * report failures without importing the app.
 */
export interface Runtime {
  connectivity: {
    /** A user action got no answer after its retries (05 §C.12 trigger a). */
    reportFailure: () => void;
    tryNow: () => void;
    stop: () => void;
  };
  /** Start SSE and the heartbeat once the device is paired (05 §C.1, §B.4.4). */
  startLive: () => void;
}

export const RuntimeContext = createContext<Runtime | null>(null);

export function useRuntime(): Runtime {
  const runtime = use(RuntimeContext);
  if (runtime === null) throw new Error('useRuntime outside RuntimeContext');
  return runtime;
}
