import { readdirSync } from 'node:fs';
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

/** Money, stock, payroll and PIN rules (04 §F.4): their services and mappers are tested more. */
const STRICT_MODULES = new Set([
  'prices',
  'products',
  'stock',
  'customers',
  'day-close',
  'payroll',
  'employees',
  'expenses',
  'pos-admin',
]);
const modules = readdirSync(new URL('./src/modules', import.meta.url));

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    // 04 §F.4, per module: checked by every CI test run, and locally by `test:coverage`.
    coverage: {
      enabled: process.env.CI !== undefined,
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      reporter: ['text-summary'],
      thresholds: Object.fromEntries(
        modules.map((name) =>
          STRICT_MODULES.has(name)
            ? [`src/modules/${name}/*.{service,mapper}.ts`, { lines: 90, branches: 85 }]
            : [`src/modules/${name}/*.ts`, { lines: 80 }],
        ),
      ),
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
          globalSetup: ['test/helpers/require-database.ts'],
          // One PostgreSQL (test/helpers/test-db.ts): files run one after another so their
          // rolled-back transactions never wait on each other's locks (lock_timeout is 3 s).
          fileParallelism: false,
        },
      },
    ],
  },
});
