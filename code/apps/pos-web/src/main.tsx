import '@vp/ui-tokens/tokens.css';
import './styles/global.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app/App';
import { initGlitchTip } from './app/glitchtip';
import { Providers } from './app/providers';
import { createQueryClient } from './app/query-client';
import { env } from './config/env';

// 05 §B.1 order: env parse (module load) → GlitchTip → mocks (non-production only) → render.
initGlitchTip(env);

// The MODE check is inlined (not HW_FAKES_ALLOWED) so Rollup drops MSW from production builds;
// check:bundle fails if it ever comes back.
if (import.meta.env.MODE !== 'production' && env.VITE_API_MOCKS) {
  const { worker } = await import('./mocks/browser');
  await worker.start({ onUnhandledRequest: 'bypass' });
}

const container = document.getElementById('root');
if (!container) throw new Error('#root element missing from index.html');

createRoot(container).render(
  <StrictMode>
    <Providers client={createQueryClient()}>
      <App />
    </Providers>
  </StrictMode>,
);
