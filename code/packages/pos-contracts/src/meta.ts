import { z } from 'zod';

import { definePosEndpoint, Instant, POS_API_PREFIX } from './common';

/** Live events #17 (06 §B.10) and meta #18 (06 §C.14). */

/**
 * `text/event-stream` (13 §7): `id: <seq>`, `event: <type>`, `data: <SseEnvelope>`, a `: ping`
 * every 15 s. Device auth, so the sign-in screen gets live counter and cashier changes too.
 */
export const EventStreamQuery = z
  .object({
    /** For clients that cannot set the `Last-Event-ID` header; the header wins. */
    lastEventId: z.coerce.number().int().nonnegative().optional(),
  })
  .strict();

export const eventStream = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/events/stream`,
  request: { query: EventStreamQuery },
  response: { 200: z.string() },
  errors: ['DEVICE_NOT_PAIRED'],
  auth: 'device',
});

export const MetaResponse = z.object({
  /** The oldest pos-web version allowed; an older one shows "Update available · reload". */
  minClientVersion: z.string(),
  serverRelease: z.string(),
  serverTime: Instant,
});
export type MetaResponse = z.infer<typeof MetaResponse>;

export const getMeta = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/meta`,
  response: { 200: MetaResponse },
  errors: [],
  auth: 'none',
});
