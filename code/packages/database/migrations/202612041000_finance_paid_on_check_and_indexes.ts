import { type Kysely, sql } from 'kysely';

/**
 * Review PR #1: a paid expense always has its paid-on date (F-10; one without it would break the
 * expense book's lists), and indexes on the foreign keys the app searches by (F-17): the
 * orphan-photo job looks up `photo_file_id` for every candidate file.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    alter table finance.expenses
      add constraint expenses_paid_on_required_chk check (status <> 'paid' or paid_on is not null);
    create index expenses_photo_file_id_idx on finance.expenses (photo_file_id)
      where photo_file_id is not null;
    create index expenses_category_id_idx on finance.expenses (category_id);
    create index udhaar_receipts_customer_id_idx on finance.udhaar_receipts (customer_id);
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop index finance.udhaar_receipts_customer_id_idx;
    drop index finance.expenses_category_id_idx;
    drop index finance.expenses_photo_file_id_idx;
    alter table finance.expenses drop constraint expenses_paid_on_required_chk;
  `.execute(db);
}
