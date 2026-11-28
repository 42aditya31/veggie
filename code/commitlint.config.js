// Conventional Commits; scope = workspace short name (07 §12.2), e.g. feat(pos-web): …
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        'admin-web',
        'admin-api',
        'pos-web',
        'pos-api',
        'domain',
        'api-core',
        'admin-contracts',
        'pos-contracts',
        'contracts',
        'database',
        'server-core',
        'ui-tokens',
        'receipt',
        'tooling',
        'infra',
        'repo',
        'deps',
        'docs',
      ],
    ],
  },
};
