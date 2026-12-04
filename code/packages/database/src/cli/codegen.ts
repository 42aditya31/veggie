// Regenerates src/generated/db.ts from the migrated dev database (14 §7). Run: pnpm db:codegen
// The seven application schemas are introspected. `public` (Kysely's migration bookkeeping) is
// excluded. int8 maps to `number` and date to `string`, matching the pg parsers in client.ts
// (02 §9 F1; business dates are YYYY-MM-DD text, 13 §3).
// CI runs this against a fresh database and fails if the committed file differs.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) {
  console.error('✖ MIGRATION_DATABASE_URL is not set (copy .env.example to .env)');
  process.exit(1);
}

// Run the CLI's JS entry with this Node binary, with no shell, so arguments are passed verbatim
// on Windows too.
const require = createRequire(import.meta.url);
const pkgPath = require.resolve('kysely-codegen/package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { bin: string | Record<string, string> };
const bin = typeof pkg.bin === 'string' ? pkg.bin : (pkg.bin['kysely-codegen'] ?? '');

const result = spawnSync(
  process.execPath,
  [
    path.join(path.dirname(pkgPath), bin),
    '--dialect',
    'postgres',
    '--url',
    url,
    '--exclude-pattern',
    'public.*',
    '--type-mapping',
    JSON.stringify({ int8: 'number', date: 'string' }),
    '--out-file',
    'src/generated/db.ts',
  ],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
