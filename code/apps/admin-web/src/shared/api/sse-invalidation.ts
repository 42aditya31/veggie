import * as Sentry from '@sentry/react';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { EVENT_PAYLOADS, RESYNC_REQUIRED, SseEnvelope, type AppEventType } from '@vp/api-core';

/**
 * SSE event → query keys (03 B.8.4). Events are hints to refetch; nothing from a payload is shown.
 * Key segments follow the B.8.2 factories (`lists()` is `[resource, 'list']`).
 */
export type EventKeys =
  { kind: 'keys'; keys: QueryKey[] } | { kind: 'all' } | { kind: 'ignore' } | { kind: 'invalid' };

const isKnown = (type: string): type is AppEventType => Object.hasOwn(EVENT_PAYLOADS, type);

const BILL_DONE: QueryKey[] = [
  ['dashboard'],
  ['bills', 'list'],
  ['terminals'],
  ['cashiers'],
  ['payments'],
  ['day-close'],
  ['reports'],
  ['customers', 'list'],
];
const TERMINAL_SET: QueryKey[] = [['terminals'], ['cashiers'], ['staff', 'overview']];

const STOCK_FIELDS = new Set(['stock_tracking', 'created', 'archived']);

/** The payload matches its `@vp/api-core` schema: then `keys`, else null (invalid). */
const when = (type: AppEventType, payload: unknown, keys: QueryKey[]): QueryKey[] | null =>
  EVENT_PAYLOADS[type].safeParse(payload).success ? keys : null;

/**
 * Keys for a type with a payload schema; null when the payload does not match it; 'ignore' for a
 * type the Admin map does not name (B.8.4). Counter events are keyed by the entity id (B.8.4).
 */
function keysForKnown(
  type: AppEventType,
  payload: unknown,
  entityId: string,
): QueryKey[] | null | 'ignore' {
  switch (type) {
    case 'bill.completed':
      return when(type, payload, BILL_DONE);
    case 'bill.edited':
      return when(type, payload, [...BILL_DONE, ['bills', 'detail', entityId]]);
    case 'bill.customer_set':
      return when(type, payload, [
        ['bills', 'list'],
        ['bills', 'detail', entityId],
        ['customers', 'list'],
      ]);
    case 'terminal_session.changed':
      return when(type, payload, TERMINAL_SET);
    case 'terminal.heartbeat_lost':
    case 'terminal.heartbeat_restored':
    case 'terminal_device.paired':
      return when(type, payload, [['terminals']]);
    // For the counter only (06 §B.10); the Admin stream filters it out as well.
    case 'session.ended':
      return 'ignore';
    case 'product.updated': {
      const p = EVENT_PAYLOADS[type].safeParse(payload);
      if (!p.success) return null;
      return [
        ['prices', 'list'],
        ['products', 'list'],
        ...p.data.productIds.map((id) => ['products', 'detail', id]),
        ['dashboard', 'summary'],
        ['dashboard', 'attention'],
        ...(p.data.fields.some((f) => STOCK_FIELDS.has(f)) ? [['stock']] : []),
      ];
    }
    case 'stock.changed': {
      const p = EVENT_PAYLOADS[type].safeParse(payload);
      if (!p.success) return null;
      return [
        ['stock'],
        ['products', 'list'],
        ['prices', 'list'],
        ['dashboard', 'summary'],
        ['dashboard', 'attention'],
        ...(p.data.reason === 'wastage' ? [['reports', 'wastage']] : []),
      ];
    }
    case 'customer.updated': {
      const p = EVENT_PAYLOADS[type].safeParse(payload);
      if (!p.success) return null;
      const id = p.data.customerId;
      return [
        ['customers', 'list'],
        ['customers', 'detail', id],
        ['customers', 'ledger', id],
        ['customers', 'bills', id],
        ['dashboard', 'summary'],
        ...(p.data.change === 'udhaar_payment' ? [['payments'], ['day-close']] : []),
      ];
    }
    case 'cashier.updated':
      return EVENT_PAYLOADS[type].safeParse(payload).success
        ? [['cashiers'], ['terminals'], ['staff', 'overview'], ['employees', 'list']]
        : null;
    case 'terminal.updated':
      return EVENT_PAYLOADS[type].safeParse(payload).success ? TERMINAL_SET : null;
    case 'settings.updated': {
      const p = EVENT_PAYLOADS[type].safeParse(payload);
      if (!p.success) return null;
      return [['settings'], ...(p.data.fields.includes('upiId') ? [['payments', 'summary']] : [])];
    }
    case 'expense.changed': {
      const p = EVENT_PAYLOADS[type].safeParse(payload);
      if (!p.success) return null;
      return [
        ['expenses'],
        ['dashboard'],
        ...(p.data.change === 'budgets' ? [['expense-budgets']] : []),
      ];
    }
    case 'staff.changed': {
      const p = EVENT_PAYLOADS[type].safeParse(payload);
      if (!p.success) return null;
      return [
        ['employees'],
        ['advances'],
        ['expenses'],
        ['dashboard'],
        ...(p.data.change === 'pay_period_opened' ? [['pay-periods']] : []),
      ];
    }
    case 'day_close.changed': {
      const p = EVENT_PAYLOADS[type].safeParse(payload);
      if (!p.success) return null;
      return [
        ['day-close', p.data.businessDate],
        ['dashboard', 'attention'],
      ];
    }
  }
}

export function keysForEvent(envelope: SseEnvelope): EventKeys {
  if (envelope.type === RESYNC_REQUIRED) return { kind: 'all' };
  if (!isKnown(envelope.type)) return { kind: 'ignore' };
  const keys = keysForKnown(envelope.type, envelope.payload, envelope.entity.id);
  if (keys === 'ignore') return { kind: 'ignore' };
  // Every event can carry an activity line: the bell and live feed refetch (cheap).
  return keys === null ? { kind: 'invalid' } : { kind: 'keys', keys: [...keys, ['activity']] };
}

/** One `data:` line → envelope; anything else is dropped and reported without its content. */
export function parseEnvelope(data: string): SseEnvelope | null {
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    json = undefined;
  }
  const result = SseEnvelope.safeParse(json);
  if (result.success) return result.data;
  Sentry.captureMessage('SSE envelope rejected', { level: 'warning', tags: { sse: 'envelope' } });
  return null;
}

export const COALESCE_MS = 300;
const ACTIVITY: QueryKey = ['activity'];

/** Invalidates the keys of each event, deduplicated within one window (B.8.4). */
export function createInvalidator(
  client: QueryClient,
  windowMs = COALESCE_MS,
): {
  handle(envelope: SseEnvelope): void;
  invalidate(keys: readonly QueryKey[]): void;
  invalidateAll(): void;
  dispose(): void;
} {
  const pending = new Map<string, QueryKey>();
  let all = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    timer = undefined;
    if (all) void client.invalidateQueries();
    else for (const queryKey of pending.values()) void client.invalidateQueries({ queryKey });
    all = false;
    pending.clear();
  };
  const arm = () => {
    timer ??= setTimeout(flush, windowMs);
  };
  const invalidateAll = () => {
    all = true;
    arm();
  };
  const invalidate = (keys: readonly QueryKey[]) => {
    for (const key of keys) pending.set(JSON.stringify(key), key);
    arm();
  };

  return {
    handle(envelope) {
      const result = keysForEvent(envelope);
      if (result.kind === 'all') invalidateAll();
      else if (result.kind === 'keys') invalidate(result.keys);
      else {
        // Unknown or unreadable, it may still have added an activity row (B.8.4 "every event").
        if (result.kind === 'invalid') {
          Sentry.captureMessage('SSE payload rejected', {
            level: 'warning',
            tags: { sse: envelope.type },
          });
        }
        invalidate([ACTIVITY]);
      }
    },
    invalidate,
    invalidateAll,
    dispose() {
      clearTimeout(timer);
      timer = undefined;
      pending.clear();
      all = false;
    },
  };
}
