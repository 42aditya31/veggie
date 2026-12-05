import { connectListener, type Database } from '@vp/database';
import { captureError, type Logger, OutboxListener, SseHub } from '@vp/server-core';
import type { FastifyInstance } from 'fastify';

import {
  LISTEN_RETRY_MS,
  OUTBOX_POLL_MS,
  SSE_HEARTBEAT_MS,
  SSE_MAX_STREAMS_PER_DEVICE,
  SSE_REPLAY_PAGE_SIZE,
  SSE_REVALIDATE_MS,
} from '@/config/constants';
import type { AppEventRow, OutboxRepository } from '@/modules/outbox/outbox.repository';
import type { SessionEnder } from '@/modules/session/session-ender';
import type { Clock } from '@/shared/clock';

export type PosEventHub = SseHub<AppEventRow>;

/** What counters receive (06 §B.10): an allowlist; everything else never reaches a counter. */
export const POS_AUDIENCE: ReadonlySet<string> = new Set([
  'product.updated',
  'stock.changed',
  'cashier.updated',
  'terminal.updated',
  'settings.updated',
  'bill.completed',
  'bill.edited',
  'bill.customer_set',
  'customer.updated',
  'terminal_session.changed',
  'session.ended',
  'resync.required',
]);

/** Defence in depth (06 §B.10): no cost, margin or PIN key ever reaches a counter. */
const DENIED_KEY = /^(cost|margin|pin)/i;

export function stripDenied(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripDenied);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !DENIED_KEY.test(key))
        .map(([key, inner]) => [key, stripDenied(inner)]),
    );
  }
  return value;
}

/**
 * The counters' event streams over `platform.app_events`. Streams are keyed by device (at most 3
 * each). `session.ended` is targeted: the route drops it for streams of other terminals.
 */
export function createEventHub(d: {
  db: Database;
  outbox: OutboxRepository;
  clock: Clock;
  logger: Logger;
}): PosEventHub {
  return new SseHub<AppEventRow>({
    heartbeatMs: SSE_HEARTBEAT_MS,
    revalidateMs: SSE_REVALIDATE_MS,
    maxStreamsPerUser: SSE_MAX_STREAMS_PER_DEVICE,
    pageSize: SSE_REPLAY_PAGE_SIZE,
    audience: (event) => POS_AUDIENCE.has(event.type),
    loadSince: (afterSeq, limit) => d.outbox.eventsAfter(d.db, afterSeq, limit),
    oldestSeq: () => d.outbox.oldestSeq(d.db),
    latestSeq: () => d.outbox.latestSeq(d.db),
    toEnvelope: (event) => ({
      seq: event.seq,
      type: event.type,
      at: event.created_at.toISOString(),
      entity: { type: event.entity_type, id: event.entity_id },
      payload: stripDenied(event.payload),
    }),
    now: () => d.clock.now(),
    onError: (error) => {
      d.logger.error({ err: error }, 'event stream failed');
    },
  });
}

/** `LISTEN vp_events` on its own connection; each NOTIFY wakes the hub and the session ender. */
export function createOutboxListener(d: {
  databaseUrl: string;
  onEvent: () => void;
  logger: Logger;
}): OutboxListener {
  let lost = false;
  return new OutboxListener({
    connect: () =>
      connectListener({ connectionString: d.databaseUrl, applicationName: 'vp-pos-api-listen' }),
    channel: 'vp_events',
    onNotify: () => {
      lost = false;
      d.onEvent();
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

/** Readiness (06 §G): without its LISTEN connection a counter would miss live changes. */
export function checkListening(listener: OutboxListener | null): Promise<void> {
  return listener?.listening === false
    ? Promise.reject(new Error('the event listener is not connected'))
    : Promise.resolve();
}

export interface PosEvents {
  hub: PosEventHub;
  ender: SessionEnder;
  listener: OutboxListener | null;
  /** Wakes the hub and the session ender (NOTIFY, poll). */
  wake: () => void;
}

/**
 * Starts the hub, the listener and the 5 s outbox poll (06 §B.12) when the app is ready; stops them
 * first on close (a stream is an open response).
 */
export function registerSse(app: FastifyInstance, events: PosEvents, logger: Logger): void {
  let poll: NodeJS.Timeout | null = null;
  app.addHook('onReady', async () => {
    events.hub.start();
    await events.listener?.start();
    poll = setInterval(events.wake, OUTBOX_POLL_MS);
    poll.unref();
    void events.ender.poll().catch((error: unknown) => {
      logger.error({ err: error }, 'session ender failed');
    });
  });
  app.addHook('preClose', async () => {
    if (poll) clearInterval(poll);
    events.hub.closeAll();
    await events.listener?.stop();
  });
}
