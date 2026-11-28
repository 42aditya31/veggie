import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type { Kysely } from 'kysely';
import { type Migration, type MigrationProvider, Migrator } from 'kysely/migration';

import { SCHEMA_NAMES } from './schemas';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));

/**
 * `000_roles_and_grants.ts` (bootstrap), or `YYYYMMDDHHmm_<schema>_<short_description>.ts`
 * (14 §7). The schema segment must name a schema from 14 §2.1.
 */
export const MIGRATION_NAME_PATTERN = new RegExp(
  `^(000_roles_and_grants|\\d{12}_(${SCHEMA_NAMES.join('|')})_[a-z0-9]+(_[a-z0-9]+)*)\\.ts$`,
);

export const isMigrationFile = (file: string): boolean =>
  file.endsWith('.ts') && !file.endsWith('.d.ts') && !file.endsWith('.test.ts');

/**
 * Loads migrations with file:// URLs. Kysely's FileMigrationProvider imports raw absolute paths,
 * which fails for ESM on Windows dev machines. A file with an invalid name aborts the run.
 */
export class TsFileMigrationProvider implements MigrationProvider {
  constructor(private readonly folder: string = MIGRATIONS_DIR) {}

  async getMigrations(): Promise<Record<string, Migration>> {
    const files = (await readdir(this.folder)).filter(isMigrationFile).sort();
    const migrations: Record<string, Migration> = {};
    for (const file of files) {
      if (!MIGRATION_NAME_PATTERN.test(file)) {
        throw new Error(`Invalid migration file name "${file}" (expected 14 §7 naming)`);
      }
      const mod = (await import(pathToFileURL(path.join(this.folder, file)).href)) as Migration;
      migrations[file.replace(/\.ts$/, '')] = mod;
    }
    return migrations;
  }
}

export function createMigrator(db: Kysely<unknown>, folder?: string): Migrator {
  return new Migrator({ db, provider: new TsFileMigrationProvider(folder) });
}
