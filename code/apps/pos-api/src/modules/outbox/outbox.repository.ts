import { type AppEventPayload, type AppEventType, EVENT_PAYLOADS } from '@vp/api-core';
import type { Database } from '@vp/database';
import { sql } from 'kysely';

export type PosActivityType = 'sale' | 'edit' | 'pos';

interface PosEventOf<T extends AppEventType> {
  type: T;
  entityType: string;
  entityId: string;
  /** The cashier who acted, or null for the system (session ender, sweeper, pairing). */
  cashierId: number | null;
  /** Set for counter events; `session.ended` is delivered only to this terminal (06 §B.10). */
  terminalId: number | null;
  payload: AppEventPayload<T>;
  activity?: { type: PosActivityType; text: string };
  createdAt: Date;
}

/** One outbox event: the payload type follows `type`. */
export type PosEvent = { [T in AppEventType]: PosEventOf<T> }[AppEventType];

/**
 * The transactional outbox (02 §5, 06 §B.11): `platform.app_events` rows written inside the
 * business transaction, so an event exists exactly when its change does. Payloads are parsed with
 * their `@vp/api-core` schema first: a mismatch is a bug and never leaves the server.
 */
export function createOutboxRepository() {
  return {
    async insertEvents(db: Database, events: readonly PosEvent[]): Promise<void> {
      if (events.length === 0) return;
      await db
        .insertInto('platform.app_events')
        .values(
          events.map((event) => ({
            type: event.type,
            source_app: 'pos',
            entity_type: event.entityType,
            entity_id: event.entityId,
            actor_type: event.cashierId === null ? 'system' : 'cashier',
            actor_id: event.cashierId,
            terminal_id: event.terminalId,
            activity_type: event.activity?.type ?? null,
            text: event.activity?.text ?? null,
            payload: JSON.stringify(EVENT_PAYLOADS[event.type].parse(event.payload)),
            created_at: event.createdAt,
          })),
        )
        .execute();
    },

    /** Stored events after a sequence, oldest first (06 §B.10). */
    eventsAfter: (db: Database, afterSeq: number, limit: number) =>
      db
        .selectFrom('platform.app_events')
        .select(['seq', 'type', 'entity_type', 'entity_id', 'terminal_id', 'payload', 'created_at'])
        .where('seq', '>', afterSeq)
        .orderBy('seq')
        .limit(limit)
        .execute(),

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
export type AppEventRow = Awaited<ReturnType<OutboxRepository['eventsAfter']>>[number];
