import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';

/**
 * Activity feed and live events #90–#91 (04 §C.16). The feed is the outbox rows that carry an
 * activity line; the stream (13 §7) sends every event as an invalidation hint.
 */

export const ACTIVITY_TYPES = [
  'sale',
  'edit',
  'pos',
  'price',
  'stock',
  'staff',
  'expense',
] as const;
export const ActivityType = z.enum(ACTIVITY_TYPES);
export type ActivityType = z.infer<typeof ActivityType>;

export const ActivityQuery = z.object({
  /** Comma list, e.g. `sale,edit,pos` ("Live counter activity"); default every type. */
  types: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t !== ''),
    )
    .pipe(z.array(ActivityType).min(1))
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  /** `nextCursor` of the previous page. */
  cursor: z
    .string()
    .regex(/^[1-9]\d{0,15}$/)
    .optional(),
});
export type ActivityQuery = z.infer<typeof ActivityQuery>;

export const ActivityItem = z.object({
  seq: z.number().int(),
  activityType: ActivityType,
  /** Shown as it is. The Manager gets staff payments as "Salary ₹ •••• paid · Pooja" (04 §E.5). */
  text: z.string(),
  at: z.iso.datetime(),
  entity: z.object({ type: z.string(), id: z.string() }),
  /** The counter for POS events; null for back-office ones. */
  terminalCode: z.string().nullable(),
});

export const ActivityResponse = z.object({
  /** Newest first. */
  items: z.array(ActivityItem),
  nextCursor: z.string().nullable(),
});
export type ActivityResponse = z.infer<typeof ActivityResponse>;

export const EventStreamQuery = z.object({
  /** For clients that cannot set the `Last-Event-ID` header; the header wins. */
  lastEventId: z
    .string()
    .regex(/^\d{1,16}$/)
    .optional(),
});

export const listActivity = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/activity`,
  request: { query: ActivityQuery },
  response: { 200: ActivityResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED'],
  auth: 'authenticated',
});

/**
 * #91: `text/event-stream` (13 §7): `id: <seq>`, `event: <type>`, `data: <SseEnvelope>`, a
 * `: ping` comment every 15 s, replay after `Last-Event-ID`, `resync.required` when that is no
 * longer possible. At most 5 streams per user; the oldest is closed.
 */
export const streamEvents = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/events/stream`,
  request: { query: EventStreamQuery },
  response: { 200: z.string() },
  errors: ['UNAUTHENTICATED', 'RATE_LIMITED'],
  auth: 'authenticated',
});
