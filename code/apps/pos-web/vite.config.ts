import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { z } from 'zod';

// 05 §B.2.1. Same-origin cookie model locally: /api/pos is proxied to pos-api (07 §10.1).
/** The calendar version from package.json, compared with the backend's MIN_CLIENT_VERSION (05 §B.14). */
const { version } = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (
    mode === 'production' &&
    (env.VITE_API_MOCKS === 'true' || env.VITE_ENABLE_DEMO_SCALE === 'true')
  ) {
    throw new Error('Mocks and the demo scale are not allowed in a production build'); // 05 §D.3
  }
  // Stands in for nginx when the local API runs with PLATFORM_KEYS (spec 17 §3.5). Not a VITE_
  // variable, so it is never put in the browser bundle.
  const platformKey = loadEnv(mode, process.cwd(), 'VP_PLATFORM_KEY').VP_PLATFORM_KEY;
  const apiProxy = {
    '/api/pos': {
      target: 'http://localhost:4002',
      changeOrigin: false,
      ...(platformKey ? { headers: { 'x-vp-platform-key': platformKey } } : {}),
    },
  };
  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt', // update only when the cashier accepts (05 §B.14)
        injectRegister: false, // registered from src/app/pwa.ts when the update flow lands
        manifest: false, // public/manifest.webmanifest is the source
        workbox: {
          globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],
          globIgnores: ['**/mockServiceWorker.js'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [], // nothing from /api is ever cached (ADR-007: no offline billing)
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    define: { __APP_VERSION__: JSON.stringify(version) },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    css: { modules: { localsConvention: 'camelCaseOnly' } },
    server: { port: 5174, strictPort: true, proxy: apiProxy },
    preview: { port: 4174, strictPort: true, proxy: apiProxy },
    build: {
      target: 'es2022',
      sourcemap: 'hidden', // uploaded to GlitchTip by CI, never served (02 §13)
      manifest: true, // read by scripts/check-bundle.mjs
      rolldownOptions: {
        output: {
          // Vendor split (05 §B.2.1), in Vite 8 / Rolldown codeSplitting form.
          codeSplitting: {
            groups: [
              // react-dom/server belongs to the lazy print chunk (05 §B.13.4), not this initial one.
              {
                name: 'react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/](?!server|cjs[\\/]react-dom-server)/,
              },
              { name: 'query', test: /node_modules[\\/]@tanstack[\\/]react-query/ },
            ],
          },
        },
      },
    },
  };
});
