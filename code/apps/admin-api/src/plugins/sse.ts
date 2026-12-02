import { connectListener, type Database } from '@vp/database';
import { type Logger, OutboxListener, SseHub } from '@vp/server-core';
import type { FastifyInstance } from 'fastify';

import {
  LISTEN_RETRY_MS,
  SSE_HEARTBEAT_MS,
  SSE_MAX_STREAMS_PER_USER,
  SSE_REPLAY_PAGE_SIZE,
  SSE_REVALIDATE_MS,
} from '@/config/constants';
import type { Clock } from '@/shared/clock';
import type { AppEventRow, OutboxRepository } from '@/shared/repositories/outbox.repository';

export type AdminEventHub = SseHub<AppEventRow>;

/** The Admin's event streams over `platform.app_events` (04 §B.9). */
export function createEventHub(d: {
  db: Database;
  outbox: OutboxRepository;
  clock: Clock;
  logger: Logger;
}): AdminEventHub {
  return new SseHub<AppEventRow>({
    heartbeatMs: SSE_HEARTBEAT_MS,
    revalidateMs: SSE_REVALIDATE_MS,
    maxStreamsPerUser: SSE_MAX_STREAMS_PER_USER,
    pageSize: SSE_REPLAY_PAGE_SIZE,
    // The Admin audience is every event except the POS-private ones (13 §7).
    audience: (event) => event.type !== 'session.ended',
    loadSince: (afterSeq, limit) => d.outbox.eventsAfter(d.db, afterSeq, limit),
    oldestSeq: () => d.outbox.oldestSeq(d.db),
    latestSeq: () => d.outbox.latestSeq(d.db),
    toEnvelope: (event) => ({
      seq: event.seq,
      type: event.type,
      at: event.created_at.toISOString(),
      entity: { type: event.entity_type, id: event.entity_id },
      payload: event.payload,
    }),
    now: () => d.clock.now(),
    onError: (error) => {
      d.logger.error({ err: error }, 'event stream failed');
    },
  });
}

/** `LISTEN vp_events` on a connection of its own; each NOTIFY wakes the hub (04 §B.9). */
export function createOutboxListener(d: {
  databaseUrl: string;
  hub: AdminEventHub;
  logger: Logger;
}): OutboxListener {
  return new OutboxListener({
    connect: () =>
      connectListener({ connectionString: d.databaseUrl, applicationName: 'vp-admin-api-listen' }),
    channel: 'vp_events',
    onNotify: () => {
      void d.hub.pump();
    },
    onError: (error) => {
      d.logger.warn({ err: error }, 'event listener connection failed; retrying');
    },
    retryMs: LISTEN_RETRY_MS,
  });
}

/** Starts the hub's timers and the listener when the app is ready; stops both on close. */
export function registerSse(
  app: FastifyInstance,
  events: { hub: AdminEventHub; listener: OutboxListener | null },
): void {
  app.addHook('onReady', async () => {
    events.hub.start();
    await events.listener?.start();
  });
  app.addHook('onClose', async () => {
    await events.listener?.stop();
    events.hub.closeAll();
  });
}
