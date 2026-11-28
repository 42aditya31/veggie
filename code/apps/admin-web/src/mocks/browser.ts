import { setupWorker } from 'msw/browser';

import { handlers } from './handlers';

/** Loaded only in dev with VITE_API_MOCKS=true (dynamic import in main.tsx). Never in production. */
export const worker = setupWorker(...handlers);
