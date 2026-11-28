import { type Kysely, sql } from 'kysely';

/**
 * Bootstrap migration (14 §2). It creates the seven application schemas, owned by vp_owner, and
 * grants schema USAGE following the 14 §2.3 matrix. Table privileges are granted by each schema
 * migration. The database roles exist before this runs: they are cluster-level and the migrator
 * logs in as one of them, so they are created by provisioning/create-roles.sql (ADR-015).
 */
const SCHEMAS = ['platform', 'catalog', 'inventory', 'staff', 'finance', 'customers', 'sales'];

/** vp_pos_app has no grants on any finance table (14 §2.3), so it gets no USAGE there. */
const POS_SCHEMAS = new Set(['platform', 'catalog', 'inventory', 'staff', 'customers', 'sales']);

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const schema of SCHEMAS) {
    const s = sql.id(schema);
    await sql`create schema ${s} authorization vp_owner`.execute(db);
    await sql`revoke all on schema ${s} from public`.execute(db);
    await sql`grant usage on schema ${s} to vp_admin_app, vp_readonly`.execute(db);
    if (POS_SCHEMAS.has(schema)) {
      await sql`grant usage on schema ${s} to vp_pos_app`.execute(db);
    }
  }
}

export async function down(db: Kysely<unknown>): Promise<void> {
  for (const schema of [...SCHEMAS].reverse()) {
    await sql`drop schema if exists ${sql.id(schema)} restrict`.execute(db);
  }
}
