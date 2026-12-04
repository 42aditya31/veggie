import { type AppEventPayload, type AppEventType, EVENT_PAYLOADS } from '@vp/api-core';
import type { Database } from '@vp/database';
import { sql } from 'kysely';

import type { ActivityType } from '../activity-text';

export interface OutboxEvent<T extends AppEventType> {
  type: T;
  /** e.g. `settings` / `1` (04 §C.16.3). */
  entityType: string;
  entityId: string;
  /** The admin user who made the change. */
  actorId: number;
  payload: AppEventPayload<T>;
  /** The activity-feed line, when the endpoint writes one (04 §C.0.1 "Events"). */
  activity?: { type: ActivityType; text: string };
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
          activity_type: event.activity?.type ?? null,
          text: event.activity?.text ?? null,
          payload: JSON.stringify(payload),
        })
        .execute();
    },

    /** Stored events after a sequence, oldest first: what a stream has not had yet (04 §B.9). */
    eventsAfter: (db: Database, afterSeq: number, limit: number) =>
      db
        .selectFrom('platform.app_events')
        .select(['seq', 'type', 'entity_type', 'entity_id', 'payload', 'created_at'])
        .where('seq', '>', afterSeq)
        .orderBy('seq')
        .limit(limit)
        .execute(),

    /** The oldest event still stored (older ones are removed after 30 days, 04 §B.8). */
    async oldestSeq(db: Database): Promise<number | null> {
      const row = await db
        .selectFrom('platform.app_events')
        .select(sql<number | null>`min(seq)`.as('seq'))
        .executeTakeFirstOrThrow();
      return row.seq;
    },

    async latestSeq(db: Database): Promise<number> {
      const row = await db
        .selectFrom('platform.app_events')
        .select(sql<number>`coalesce(max(seq), 0)`.as('seq'))
        .executeTakeFirstOrThrow();
      return row.seq;
    },
  };
}

export type OutboxRepository = ReturnType<typeof createOutboxRepository>;
/** A stored event as the event stream reads it. */
export type AppEventRow = Awaited<ReturnType<OutboxRepository['eventsAfter']>>[number];
