import type { Database } from '@vp/database';

export interface AuditEntry {
  actorType: 'admin_user' | 'system';
  actorId: number | null;
  /** e.g. `auth.login_succeeded` (04 §E.9). */
  action: string;
  entityType: string;
  entityId: string;
  /** Changed business fields only: never PINs, hashes, tokens or pairing codes (04 §E.9). */
  before?: object;
  after?: object;
  requestId: string;
}

/** Append-only `platform.audit_log`, written inside the command's transaction (04 §E.9). */
export function createAuditRepository() {
  return {
    async insert(db: Database, entry: AuditEntry): Promise<void> {
      await db
        .insertInto('platform.audit_log')
        .values({
          actor_type: entry.actorType,
          actor_id: entry.actorId,
          action: entry.action,
          entity_type: entry.entityType,
          entity_id: entry.entityId,
          // Serialised here: pg would send a JS array as a PostgreSQL array, not as JSON.
          before: entry.before === undefined ? null : JSON.stringify(entry.before),
          after: entry.after === undefined ? null : JSON.stringify(entry.after),
          request_id: entry.requestId,
        })
        .execute();
    },
  };
}

export type AuditRepository = ReturnType<typeof createAuditRepository>;
