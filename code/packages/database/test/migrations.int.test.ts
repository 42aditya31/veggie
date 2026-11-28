// Integration test: needs PostgreSQL with roles provisioned (README "Integration tests").
// It runs every migration up, checks the schema grants, then runs everything down again.
import { Kysely, PostgresDialect, sql } from 'kysely';
import { NO_MIGRATIONS } from 'kysely/migration';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMigrator } from '../src/migrator';
import { SCHEMA_NAMES } from '../src/schemas';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL is required for integration tests');

const db = new Kysely<unknown>({
  dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 1 }) }),
});
const migrator = createMigrator(db);

beforeAll(async () => {
  const { error } = await migrator.migrateToLatest();
  if (error) throw error instanceof Error ? error : new Error(JSON.stringify(error));
});

afterAll(async () => {
  await db.destroy();
});

const hasUsage = async (role: string, schema: string): Promise<boolean> => {
  const { rows } = await sql<{ ok: boolean }>`
    select has_schema_privilege(${role}, ${schema}, 'USAGE') as ok`.execute(db);
  return rows[0]?.ok === true;
};

describe('000_roles_and_grants', () => {
  it('creates all seven schemas owned by vp_owner', async () => {
    const { rows } = await sql<{ nspname: string; owner: string }>`
      select nspname, pg_get_userbyid(nspowner) as owner from pg_namespace
      where nspname = any(${SCHEMA_NAMES})`.execute(db);
    expect(rows.map((r) => r.nspname).sort()).toEqual([...SCHEMA_NAMES].sort());
    expect(new Set(rows.map((r) => r.owner))).toEqual(new Set(['vp_owner']));
  });

  it('grants schema usage per 14 §2.3', async () => {
    for (const schema of SCHEMA_NAMES) {
      expect(await hasUsage('vp_admin_app', schema), `admin ${schema}`).toBe(true);
      expect(await hasUsage('vp_readonly', schema), `readonly ${schema}`).toBe(true);
      expect(await hasUsage('vp_pos_app', schema), `pos ${schema}`).toBe(schema !== 'finance');
    }
  });

  it('gives application roles no access to public', async () => {
    expect(await hasUsage('vp_admin_app', 'public')).toBe(false);
    expect(await hasUsage('vp_pos_app', 'public')).toBe(false);
  });

  it('migrates down cleanly and back up', async () => {
    const down = await migrator.migrateTo(NO_MIGRATIONS);
    expect(down.error).toBeUndefined();
    const up = await migrator.migrateToLatest();
    expect(up.error).toBeUndefined();
  });
});
