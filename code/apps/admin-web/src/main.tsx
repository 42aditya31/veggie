import '@vp/ui-tokens/fonts.css';
import '@vp/ui-tokens/tokens.css';
import './styles/global.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';

import { Providers } from './app/providers';
import { createQueryClient } from './app/query-client';
import { routes } from './app/routes';
import { initSentry } from './app/sentry';
import { env } from './config/env';

// 03 §B.1 order: env parse (module load) → mock worker → GlitchTip → render.
if (!import.meta.env.PROD && env.VITE_API_MOCKS) {
  const { worker } = await import('./mocks/browser');
  await worker.start({ onUnhandledRequest: 'bypass' });
}

initSentry(env);

const container = document.getElementById('root');
if (!container) throw new Error('#root element missing from index.html');

createRoot(container).render(
  <StrictMode>
    <Providers client={createQueryClient()}>
      <RouterProvider router={createBrowserRouter(routes)} />
    </Providers>
  </StrictMode>,
);
