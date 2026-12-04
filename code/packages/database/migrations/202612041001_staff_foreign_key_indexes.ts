import { type Kysely, sql } from 'kysely';

/** Review PR #1, F-17: indexes on the staff foreign keys the app searches by. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create index advances_employee_id_idx on staff.advances (employee_id);
    create index staff_payments_advance_id_idx on staff.staff_payments (advance_id)
      where advance_id is not null;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop index staff.staff_payments_advance_id_idx;
    drop index staff.advances_employee_id_idx;
  `.execute(db);
}
