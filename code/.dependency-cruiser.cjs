// Dependency boundaries (07 §5.2). `pnpm lint:deps` fails CI on any error-level violation.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-app-to-app',
      severity: 'error',
      comment: 'An app never imports another app (07 §5.2).',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/([^/]+)/', pathNot: '^apps/$1/' },
    },
    {
      name: 'no-frontend-to-server',
      severity: 'error',
      comment: 'Frontends and UI packages never touch server code or drivers.',
      from: { path: '^(apps/[^/]+-web|packages/ui-tokens|packages/receipt)/' },
      to: {
        path: [
          '^packages/database/',
          '^packages/server-core/',
          'node_modules/(pg|kysely|fastify|pino|@sentry/node)/',
        ],
      },
    },
    {
      name: 'no-cross-contracts-admin',
      severity: 'error',
      from: { path: '^apps/admin-' },
      to: { path: '^packages/pos-contracts/' },
    },
    {
      name: 'no-cross-contracts-pos',
      severity: 'error',
      from: { path: '^apps/pos-' },
      to: { path: '^packages/admin-contracts/' },
    },
    {
      name: 'no-package-to-app',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment: '@vp/domain imports nothing but its own files (07 §4).',
      from: { path: '^packages/domain/src/' },
      to: { pathNot: ['^packages/domain/'] },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-deep-feature-import',
      severity: 'error',
      comment: 'Import another feature only through its index.ts (07 §3.1).',
      from: { path: '^apps/[^/]+/src/features/([^/]+)/' },
      to: {
        path: '^apps/[^/]+/src/features/([^/]+)/.+',
        pathNot: ['^apps/[^/]+/src/features/$1/', '^apps/[^/]+/src/features/[^/]+/index\\.tsx?$'],
      },
    },
    {
      name: 'admin-api-module-boundaries',
      severity: 'error',
      comment:
        'An admin-api module reaches another module only through its service, never its repository, ' +
        'mapper or routes (04 §B.1). Needs @/ resolved: pnpm lint:deps runs admin-api with its tsconfig.',
      from: { path: '^apps/admin-api/src/modules/([^/]+)/' },
      to: {
        path: '^apps/admin-api/src/modules/[^/]+/',
        pathNot: [
          '^apps/admin-api/src/modules/$1/',
          '^apps/admin-api/src/modules/[^/]+/[^/]+\\.service\\.ts$',
        ],
      },
    },
    {
      name: 'admin-api-shared-not-modules',
      severity: 'error',
      comment: 'admin-api shared/ code never imports from modules/ (04 §B.1).',
      from: { path: '^apps/admin-api/src/shared/' },
      to: { path: '^apps/admin-api/src/modules/' },
    },
    {
      name: 'no-orphans',
      severity: 'warn',
      from: {
        orphan: true,
        pathNot: [
          '\\.d\\.ts$',
          '(^|/)(vite|vitest|tsup|eslint|commitlint)\\.config\\.(js|ts|cjs|mjs)$',
          '\\.test\\.tsx?$',
          '/migrations/',
          '/scripts/',
          '/src/cli/',
          '/src/main\\.tsx?$',
          '/test/',
          '^packages/[^/]+/src/index\\.ts$', // public entry points of not-yet-consumed packages
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['/dist/', '/dist-test/', '/coverage/', 'mockServiceWorker\\.js$'] },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
