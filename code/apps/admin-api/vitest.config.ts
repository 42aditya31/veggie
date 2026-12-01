import { fileURLToPath } from 'node:url';

import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Tests that need PostgreSQL (04 §F.2): module API tests are `*.int.test.ts`, the same suffix as
 * @vp/database, and cross-module flows live in test/integration/. Everything else is a unit test.
 */
const INTEGRATION = [
  'src/**/*.int.test.ts',
  'test/**/*.int.test.ts',
  'test/integration/**/*.test.ts',
];

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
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
          globalSetup: ['test/helpers/require-database.ts'],
          // One PostgreSQL (test/helpers/test-db.ts): files run one after another so their
          // rolled-back transactions never wait on each other's locks (lock_timeout is 3 s).
          fileParallelism: false,
        },
      },
    ],
  },
});
