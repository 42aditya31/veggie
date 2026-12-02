// Migration CLI (14 §7, 12 §5). Usage:
//   migrate.ts latest | down | status | reset | make <schema>_<short_description>
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { Kysely, PostgresDialect } from 'kysely';
import { type MigrationResultSet, NO_MIGRATIONS } from 'kysely/migration';
import pg from 'pg';
import { z } from 'zod';

import { createMigrator, MIGRATION_NAME_PATTERN, MIGRATIONS_DIR } from '../migrator';

const EnvSchema = z.object({
  MIGRATION_DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error:
      'MIGRATION_DATABASE_URL must be a postgres:// URL for role vp_migrator (see .env.example)',
  }),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

const [command, arg] = process.argv.slice(2);

const describeError = (e: unknown): string =>
  e instanceof Error ? e.message : typeof e === 'string' ? e : JSON.stringify(e);

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function report({ error, results }: MigrationResultSet): void {
  for (const r of results ?? []) {
    const mark = r.status === 'Success' ? '✔' : r.status === 'Error' ? '✖' : '–';
    console.log(`${mark} ${r.direction.toLowerCase()} ${r.migrationName} (${r.status})`);
  }
  if (results?.length === 0) console.log('Nothing to do.');
  if (error) fail(describeError(error));
}

async function make(name: string | undefined): Promise<void> {
  if (!name) fail('Usage: migrate:make <schema>_<short_description>, e.g. sales_add_bill_delivery');
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
  const file = `${stamp}_${name}.ts`;
  if (!MIGRATION_NAME_PATTERN.test(file)) {
    fail(
      `"${file}" does not match YYYYMMDDHHmm_<schema>_<short_description>.ts with a 14 §2.1 schema`,
    );
  }
  const body = `import { type Kysely, sql } from 'kysely';

// 14 §7: raw SQL for DDL; grants for new tables go in this same migration (14 §2.3).
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql\`\`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql\`\`.execute(db);
}
`;
  await writeFile(path.join(MIGRATIONS_DIR, file), body, { flag: 'wx' });
  console.log(`Created migrations/${file}`);
  console.log('Set LATEST_MIGRATION in src/migration-state.ts to its name.');
}

async function main(): Promise<void> {
  if (command === 'make') return make(arg);
  if (!command || !['latest', 'down', 'status', 'reset'].includes(command)) {
    fail('Usage: migrate.ts latest | down | status | reset | make <schema>_<desc>');
  }

  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success)
    fail(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));
  const env = parsed.data;

  const db = new Kysely<unknown>({
    dialect: new PostgresDialect({
      pool: new pg.Pool({ connectionString: env.MIGRATION_DATABASE_URL, max: 1 }),
    }),
  });
  const migrator = createMigrator(db);
  try {
    if (command === 'latest') report(await migrator.migrateToLatest());
    if (command === 'down') {
      if (env.NODE_ENV === 'production')
        fail('down() is local-only; production rolls forward (14 §7)');
      report(await migrator.migrateDown());
    }
    if (command === 'reset') {
      if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') {
        fail('reset refuses unless NODE_ENV is development or test (07 §9)');
      }
      report(await migrator.migrateTo(NO_MIGRATIONS));
      report(await migrator.migrateToLatest());
    }
    if (command === 'status') {
      for (const m of await migrator.getMigrations()) {
        console.log(`${m.executedAt ? '✔ applied' : '· pending'}  ${m.name}`);
      }
    }
  } finally {
    await db.destroy();
  }
}

main().catch((err: unknown) => {
  fail(describeError(err));
});
