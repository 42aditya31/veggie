import { type Kysely, sql } from 'kysely';

/**
 * Product photos (spec 16 §3): up to three square photos per product, position 0 = the main one.
 * Each photo is two stored files: the 1 024 px picture and its 256 px thumbnail, both in
 * `platform.files` under `product-photos/`. A save replaces the product's rows (delete + insert),
 * so the Admin app may delete them. The POS reads nothing here in v1 (spec 16 PP-OQ-1).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create table catalog.product_photos (
      product_id         integer not null references catalog.products (id),
      position           smallint not null,
      file_id            uuid not null references platform.files (id),
      thumb_file_id      uuid not null references platform.files (id),
      created_by_user_id bigint not null references platform.admin_users (id),
      created_at         timestamptz not null default now(),
      constraint product_photos_pkey primary key (product_id, position),
      constraint product_photos_position_chk check (position between 0 and 2),
      constraint product_photos_file_id_key unique (file_id),
      constraint product_photos_thumb_file_id_key unique (thumb_file_id),
      constraint product_photos_distinct_files_chk check (file_id <> thumb_file_id)
    );
  `.execute(db);

  await sql`
    grant select, insert, delete on catalog.product_photos to vp_admin_app;
    grant select on catalog.product_photos to vp_readonly;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop table catalog.product_photos`.execute(db);
}
