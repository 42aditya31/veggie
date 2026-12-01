import { type AppEventPayload, type AppEventType, EVENT_PAYLOADS } from '@vp/api-core';
import type { Database } from '@vp/database';

export interface OutboxEvent<T extends AppEventType> {
  type: T;
  /** e.g. `settings` / `1` (04 §C.16.3). */
  entityType: string;
  entityId: string;
  /** The admin user who made the change. */
  actorId: number;
  payload: AppEventPayload<T>;
}

/**
 * The transactional outbox (02 §5): one `platform.app_events` row per change, written in the
 * command's own transaction, so the event exists exactly when the change does. The insert trigger
 * NOTIFYs `vp_events`, and the SSE hubs of both backends pass it on.
 */
export function createOutboxRepository() {
  return {
    async insert<T extends AppEventType>(db: Database, event: OutboxEvent<T>): Promise<void> {
      // The payload must match its @vp/api-core schema: a mismatch is a bug, never sent on.
      const payload: unknown = EVENT_PAYLOADS[event.type].parse(event.payload);
      await db
        .insertInto('platform.app_events')
        .values({
          type: event.type,
          source_app: 'admin',
          entity_type: event.entityType,
          entity_id: event.entityId,
          actor_type: 'admin_user',
          actor_id: event.actorId,
          payload: JSON.stringify(payload),
        })
        .execute();
    },
  };
}

export type OutboxRepository = ReturnType<typeof createOutboxRepository>;
