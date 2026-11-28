// Root ESLint flat config — maps workspace globs to the shared configs (07 §8).
// Each workspace's `lint` script runs `eslint .`, which resolves this file.
import { base, node, react, scripts } from '@vp/eslint-config';

const scope = (files, configs) => configs.map((c) => ({ ...c, files }));

export default [
  ...base,
  ...scope(
    [
      'apps/*-web/**/*.{ts,tsx}',
      'packages/ui-tokens/**/*.{ts,tsx}',
      'packages/receipt/**/*.{ts,tsx}',
    ],
    react,
  ),
  ...scope(
    [
      'apps/*-api/**/*.ts',
      'packages/database/**/*.ts',
      'packages/server-core/**/*.ts',
      '**/*.config.ts',
    ],
    node,
  ),
  ...scope(['scripts/**', '**/scripts/**', '**/src/cli/**'], scripts),
];
