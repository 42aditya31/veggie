import { setupWorker } from 'msw/browser';

import { handlers } from './handlers';

/** Loaded only in dev and test builds with VITE_API_MOCKS=true (dynamic import in main.tsx). */
export const worker = setupWorker(...handlers);
