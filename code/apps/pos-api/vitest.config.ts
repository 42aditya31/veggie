import { fileURLToPath } from 'node:url';

import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Tests that need PostgreSQL (06 §F.8) are `*.int.test.ts`; they run in a scratch database made
 * for the run and dropped after it (test/helpers/scratch-db.ts). Everything else is a unit test.
 */
const INTEGRATION = ['src/**/*.int.test.ts', 'test/**/*.int.test.ts'];

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    // 06 §F.9: money, stock and session code ≥ 90 % lines, the app ≥ 80 %.
    coverage: {
      enabled: process.env.CI !== undefined,
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/main.ts'],
      reporter: ['text-summary', 'text'],
      thresholds: {
        lines: 80,
        'src/modules/{sales,edits,session,stock,numbering,outbox}/**/*.ts': { lines: 90 },
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...INTEGRATION],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: INTEGRATION,
          globalSetup: ['test/helpers/scratch-db.ts'],
          // One scratch database: files run one after another.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
