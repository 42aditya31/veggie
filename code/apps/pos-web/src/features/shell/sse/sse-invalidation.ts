import type { QueryKey } from '@tanstack/react-query';
import { type AppEventType, EVENT_PAYLOADS, RESYNC_REQUIRED, type SseEnvelope } from '@vp/api-core';

import {
  billKeys,
  catalogKeys,
  customerKeys,
  deviceKeys,
  sessionKeys,
} from '@/shared/api/query-keys';

/** What a handler may do; the live controller supplies it (05 §B.8.4). */
export interface EventContext {
  invalidate: (keys: readonly QueryKey[]) => void;
  invalidateAll: () => void;
  currentSessionId: () => number | null;
  /** A matching `session.ended`: forced sign-out with the server's message (05 §C.13). */
  ended: (message: string) => void;
  /** A payload failed its schema: dropped, reported without content. */
  invalid: (type: string) => void;
}

type Handler<T extends AppEventType> = (
  payload: ReturnType<(typeof EVENT_PAYLOADS)[T]['parse']>,
  ctx: EventContext,
) => void;

const catalog: Handler<'product.updated' | 'stock.changed'> = (_p, ctx) => {
  ctx.invalidate([catalogKeys.all]);
};

/** The events the POS stream carries (06 §B.10 allowlist), each with its refresh. */
const HANDLERS = {
  // Tiles flash on the refetched price; cart lines keep their captured price (W13).
  'product.updated': catalog,
  'stock.changed': catalog,
  // Approver names may change; a disabled signed-in cashier also gets session.ended.
  'cashier.updated': (_p, ctx) => {
    ctx.invalidate([sessionKeys.options, sessionKeys.current]);
  },
  // Locks and sign-outs arrive as session.ended; this refreshes status and printer width.
  'terminal.updated': (_p, ctx) => {
    ctx.invalidate([sessionKeys.options, sessionKeys.current, deviceKeys.config]);
  },
  'settings.updated': (_p, ctx) => {
    ctx.invalidate([sessionKeys.current, deviceKeys.config]);
  },
  'bill.completed': (_p, ctx) => {
    ctx.invalidate([billKeys.lists, sessionKeys.summary]);
  },
  // An open edit keeps its draft; a stale save gets BILL_REVISION_CONFLICT (W11).
  'bill.edited': (p, ctx) => {
    ctx.invalidate([billKeys.lists, billKeys.detail(p.billNo), sessionKeys.summary]);
  },
  'bill.customer_set': (p, ctx) => {
    ctx.invalidate([billKeys.lists, billKeys.detail(p.billNo)]);
  },
  'customer.updated': (_p, ctx) => {
    ctx.invalidate([customerKeys.all]);
  },
  'terminal_session.changed': (_p, ctx) => {
    ctx.invalidate([sessionKeys.options]);
  },
  // Only for this browser's own session: an older one (a takeover here) is ignored (06 §B.7).
  'session.ended': (p, ctx) => {
    if (p.sessionId === ctx.currentSessionId()) ctx.ended(p.message);
  },
} satisfies { [T in AppEventType]?: Handler<T> };

export type PosEventType = keyof typeof HANDLERS;
export const POS_EVENT_TYPES = Object.keys(HANDLERS) as readonly PosEventType[];

const isPosEvent = (type: string): type is PosEventType => Object.hasOwn(HANDLERS, type);

export function handleEnvelope(envelope: SseEnvelope, ctx: EventContext): void {
  if (envelope.type === RESYNC_REQUIRED) {
    ctx.invalidateAll();
    return;
  }
  // Unknown types are ignored (13 §7 versioning rule).
  if (!isPosEvent(envelope.type)) return;
  const parsed = EVENT_PAYLOADS[envelope.type].safeParse(envelope.payload);
  if (!parsed.success) {
    ctx.invalid(envelope.type);
    return;
  }
  // Checked: HANDLERS[type] takes exactly the payload EVENT_PAYLOADS[type] has just parsed.
  const handler = HANDLERS[envelope.type] as (payload: unknown, context: EventContext) => void;
  handler(parsed.data, ctx);
}
