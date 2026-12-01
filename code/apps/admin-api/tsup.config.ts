import { defineConfig } from 'tsup';

// Workspace packages export TypeScript source, so they are bundled in (07 §6.3). Every npm package
// the bundle imports, including those imported by bundled @vp/* packages (pg, kysely, pino,
// @sentry/node), must be listed in this app's `dependencies`. tsup keeps those external and the
// image installs them. `pnpm --filter <app> smoke` fails if one is missing.
export default defineConfig({
  // dist/main.js (the server) and dist/cli.js (server commands, 04 §B.1; 12 §9).
  entry: { main: 'src/main.ts', cli: 'src/cli/index.ts' },
  format: 'esm',
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  clean: true,
  noExternal: [/^@vp\//],
});
