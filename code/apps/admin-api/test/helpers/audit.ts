import type { Database } from '@vp/database';
import { sql } from 'kysely';

/**
 * The newest audit row so far. A test keeps only rows after it (`id > start`), so audit rows a
 * developer's own use of the local database left behind never leak into its assertions.
 */
export async function latestAuditId(db: Database): Promise<number> {
  const row = await db
    .selectFrom('platform.audit_log')
    .select(sql<number>`coalesce(max(id), 0)`.as('id'))
    .executeTakeFirstOrThrow();
  return row.id;
}

/** The newest stored event so far; a test keeps only events after it, like `latestAuditId`. */
export async function latestEventSeq(db: Database): Promise<number> {
  const row = await db
    .selectFrom('platform.app_events')
    .select(sql<number>`coalesce(max(seq), 0)`.as('seq'))
    .executeTakeFirstOrThrow();
  return row.seq;
}
