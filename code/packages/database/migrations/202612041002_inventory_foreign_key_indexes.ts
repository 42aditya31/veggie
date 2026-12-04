import { type Kysely, sql } from 'kysely';

/** Review PR #1, F-17: counts are listed by product. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`create index stock_counts_product_id_idx on inventory.stock_counts (product_id)`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop index inventory.stock_counts_product_id_idx`.execute(db);
}
