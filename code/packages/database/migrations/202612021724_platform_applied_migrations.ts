import { type Kysely, sql } from 'kysely';

/**
 * `platform.applied_migrations`: the names of the migrations this database has. The backends check
 * it before they start (04 §G). It shows one column of Kysely's bookkeeping table, so the app roles
 * still get no access to `public` (14 §2, provisioning/create-roles.sql).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create view platform.applied_migrations as
    select name from public.kysely_migration;

    grant select on platform.applied_migrations to vp_admin_app, vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop view platform.applied_migrations`.execute(db);
}
