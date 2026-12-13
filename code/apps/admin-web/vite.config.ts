import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// 03 §B.2. Same-origin cookie model locally: /api/admin is proxied to admin-api (07 §10.1).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (mode === 'production' && env.VITE_API_MOCKS === 'true') {
    throw new Error('VITE_API_MOCKS=true is not allowed in a production build');
  }
  // Stands in for nginx when the local API runs with PLATFORM_KEYS (spec 17 §3.5). Not a VITE_
  // variable, so it is never put in the browser bundle.
  const platformKey = loadEnv(mode, process.cwd(), 'VP_PLATFORM_KEY').VP_PLATFORM_KEY;
  const apiProxy = {
    '/api/admin': {
      target: 'http://localhost:4001',
      changeOrigin: false,
      ...(platformKey ? { headers: { 'x-vp-platform-key': platformKey } } : {}),
    },
  };
  return {
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    css: { modules: { localsConvention: 'camelCaseOnly' } },
    server: { port: 5173, strictPort: true, proxy: apiProxy },
    preview: { port: 4173, strictPort: true, proxy: apiProxy },
    build: {
      target: 'es2022',
      sourcemap: 'hidden', // uploaded to GlitchTip by CI, never served (02 §13)
      manifest: true, // read by scripts/check-bundle.mjs
      rolldownOptions: {
        // The contract and api-core sources only declare schemas: modules whose exports nothing
        // uses are dropped, so the shell does not carry every page's contracts (11 §4 budget).
        treeshake: {
          moduleSideEffects: (id: string) =>
            !/[\\/]packages[\\/](admin-contracts|api-core)[\\/]src[\\/]/.test(id),
        },
        output: {
          // Vendor split for long-term caching (03 §B.2). forms/virtual groups join with their routes.
          codeSplitting: {
            groups: [
              // react-dom/server belongs to the lazy reprint chunk (03 C.10), not this initial one.
              {
                name: 'react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/](?!server|cjs[\\/]react-dom-server)/,
              },
              { name: 'router', test: /node_modules[\\/]react-router/ },
              { name: 'query', test: /node_modules[\\/]@tanstack[\\/]react-query/ },
              { name: 'zod', test: /node_modules[\\/]zod[\\/]/ },
              { name: 'sentry', test: /node_modules[\\/]@sentry/ },
            ],
          },
        },
      },
    },
  };
});
