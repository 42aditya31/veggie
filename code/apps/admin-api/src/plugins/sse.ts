import { connectListener, type Database } from '@vp/database';
import { captureError, type Logger, OutboxListener, SseHub } from '@vp/server-core';
import type { FastifyInstance } from 'fastify';

import {
  LISTEN_RETRY_MS,
  SSE_HEARTBEAT_MS,
  SSE_LONG_REPLAY_EVENTS,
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
    onReplay: (events) => {
      if (events > SSE_LONG_REPLAY_EVENTS) d.logger.warn({ events }, 'long event replay');
    },
  });
}

/**
 * `LISTEN vp_events` on a connection of its own; each NOTIFY wakes the hub (04 §B.9). Losing the
 * connection is reported once (04 §F.6); the retries that fail until it is back are warnings.
 */
export function createOutboxListener(d: {
  databaseUrl: string;
  hub: AdminEventHub;
  logger: Logger;
}): OutboxListener {
  let lost = false;
  return new OutboxListener({
    connect: () =>
      connectListener({ connectionString: d.databaseUrl, applicationName: 'vp-admin-api-listen' }),
    channel: 'vp_events',
    // Also called on every successful connect.
    onNotify: () => {
      lost = false;
      void d.hub.pump();
    },
    onError: (error) => {
      if (lost) {
        d.logger.warn({ err: error }, 'event listener still not connected; retrying');
        return;
      }
      lost = true;
      d.logger.error({ err: error }, 'event listener connection lost; retrying');
      captureError(error, { job: 'event-listener' });
    },
    retryMs: LISTEN_RETRY_MS,
  });
}

/** Readiness (04 §C.17): without its LISTEN connection the server would send no live events. */
export function checkListening(listener: OutboxListener | null): Promise<void> {
  return listener?.listening === false
    ? Promise.reject(new Error('the event listener is not connected'))
    : Promise.resolve();
}

/**
 * Starts the hub's timers and the listener when the app is ready, and stops both as soon as the
 * app closes: `preClose` runs before Fastify waits for open responses, and a stream is one.
 */
export function registerSse(
  app: FastifyInstance,
  events: { hub: AdminEventHub; listener: OutboxListener | null },
): void {
  app.addHook('onReady', async () => {
    events.hub.start();
    await events.listener?.start();
  });
  app.addHook('preClose', async () => {
    events.hub.closeAll();
    await events.listener?.stop();
  });
}
