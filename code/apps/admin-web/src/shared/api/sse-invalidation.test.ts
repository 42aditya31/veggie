import * as Sentry from '@sentry/react';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { createInvalidator, keysForEvent, parseEnvelope } from './sse-invalidation';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

const envelope = (type: string, payload: unknown, entityId = '1') => ({
  seq: 10,
  type,
  at: '2026-12-04T09:30:00.000Z',
  entity: { type: 'x', id: entityId },
  payload,
});

const keys = (type: string, payload: unknown, entityId?: string) =>
  keysForEvent(envelope(type, payload, entityId));

describe('keysForEvent (03 B.8.4)', () => {
  it('product.updated: lists, each detail, dashboard; stock only for stock fields', () => {
    expect(keys('product.updated', { productIds: [4, 9], fields: ['price'] })).toEqual({
      kind: 'keys',
      keys: [
        ['prices', 'list'],
        ['products', 'list'],
        ['products', 'detail', 4],
        ['products', 'detail', 9],
        ['dashboard', 'summary'],
        ['dashboard', 'attention'],
        ['activity'],
      ],
    });
    expect(keys('product.updated', { productIds: [4], fields: ['archived'] })).toMatchObject({
      keys: expect.arrayContaining([['stock']]) as unknown,
    });
  });

  it('stock.changed: stock, lists, dashboard; wastage also reports', () => {
    expect(keys('stock.changed', { productIds: [1], reason: 'receive' })).toEqual({
      kind: 'keys',
      keys: [
        ['stock'],
        ['products', 'list'],
        ['prices', 'list'],
        ['dashboard', 'summary'],
        ['dashboard', 'attention'],
        ['activity'],
      ],
    });
    expect(keys('stock.changed', { productIds: [1], reason: 'wastage' })).toMatchObject({
      keys: expect.arrayContaining([['reports', 'wastage']]) as unknown,
    });
  });

  it('customer.updated: the customer; udhaar payments also payments and day close', () => {
    expect(keys('customer.updated', { customerId: 5, change: 'visit' })).toEqual({
      kind: 'keys',
      keys: [
        ['customers', 'list'],
        ['customers', 'detail', 5],
        ['customers', 'ledger', 5],
        ['customers', 'bills', 5],
        ['dashboard', 'summary'],
        ['activity'],
      ],
    });
    expect(keys('customer.updated', { customerId: 5, change: 'udhaar_payment' })).toMatchObject({
      keys: expect.arrayContaining([['payments'], ['day-close']]) as unknown,
    });
  });

  it('cashier.updated and terminal.updated', () => {
    expect(keys('cashier.updated', { cashierCode: 'C1', change: 'disabled' })).toEqual({
      kind: 'keys',
      keys: [
        ['cashiers'],
        ['terminals'],
        ['staff', 'overview'],
        ['employees', 'list'],
        ['activity'],
      ],
    });
    expect(
      keys('terminal.updated', {
        terminalCode: 'T1',
        changes: ['locked'],
        assignedCashierCode: null,
        locked: true,
      }),
    ).toEqual({
      kind: 'keys',
      keys: [['terminals'], ['cashiers'], ['staff', 'overview'], ['activity']],
    });
  });

  it('settings.updated: settings; a UPI id change also the payment summary', () => {
    expect(keys('settings.updated', { fields: ['shopName'] })).toEqual({
      kind: 'keys',
      keys: [['settings'], ['activity']],
    });
    expect(keys('settings.updated', { fields: ['upiId'] })).toEqual({
      kind: 'keys',
      keys: [['settings'], ['payments', 'summary'], ['activity']],
    });
  });

  it('expense.changed and staff.changed', () => {
    expect(keys('expense.changed', { expenseCode: null, change: 'budgets' })).toEqual({
      kind: 'keys',
      keys: [['expenses'], ['dashboard'], ['expense-budgets'], ['activity']],
    });
    expect(keys('staff.changed', { change: 'pay_period_opened', month: '2026-12-01' })).toEqual({
      kind: 'keys',
      keys: [
        ['employees'],
        ['advances'],
        ['expenses'],
        ['dashboard'],
        ['pay-periods'],
        ['activity'],
      ],
    });
  });

  it('day_close.changed: that day and the attention list', () => {
    expect(keys('day_close.changed', { businessDate: '2026-12-03', status: 'reopened' })).toEqual({
      kind: 'keys',
      keys: [['day-close', '2026-12-03'], ['dashboard', 'attention'], ['activity']],
    });
  });

  // The POS events now carry @vp/api-core payload schemas (06 §B.11): checked like the others.
  const billNo = 'VP-C-2627-000213';
  const billCompleted = {
    billNo,
    terminalCode: 'POS-01',
    cashierCode: 'CSH-001',
    totalPaise: 24_800,
    businessDate: '2026-12-04',
    modes: ['cash'],
  };
  const billEdited = {
    billNo,
    rev: 2,
    status: 'edited',
    deltaPaise: -6_000,
    creditNoteNo: 'VP-R-2627-000045',
    settlementMode: 'upi',
    terminalCode: 'POS-01',
    cashierCode: 'CSH-001',
    businessDate: '2026-12-04',
  };
  const sessionChanged = {
    terminalCode: 'POS-01',
    cashierCode: 'CSH-001',
    sessionId: 9,
    change: 'started',
  };

  it('counter events (B.8.4), keyed by the entity id, with their payloads checked', () => {
    expect(keys('bill.completed', billCompleted, billNo)).toEqual({
      kind: 'keys',
      keys: [
        ['dashboard'],
        ['bills', 'list'],
        ['terminals'],
        ['cashiers'],
        ['payments'],
        ['day-close'],
        ['reports'],
        ['customers', 'list'],
        ['activity'],
      ],
    });
    expect(keys('bill.edited', billEdited, billNo)).toEqual({
      kind: 'keys',
      keys: [
        ['dashboard'],
        ['bills', 'list'],
        ['terminals'],
        ['cashiers'],
        ['payments'],
        ['day-close'],
        ['reports'],
        ['customers', 'list'],
        ['bills', 'detail', billNo],
        ['activity'],
      ],
    });
    expect(keys('bill.customer_set', { billNo, customerId: 481 }, billNo)).toEqual({
      kind: 'keys',
      keys: [['bills', 'list'], ['bills', 'detail', billNo], ['customers', 'list'], ['activity']],
    });
    expect(
      keys('terminal.heartbeat_lost', {
        terminalCode: 'POS-01',
        lastSeenAt: '2026-12-04T09:29:00.000Z',
      }),
    ).toEqual({ kind: 'keys', keys: [['terminals'], ['activity']] });
    expect(keys('terminal.heartbeat_restored', { terminalCode: 'POS-01' })).toEqual({
      kind: 'keys',
      keys: [['terminals'], ['activity']],
    });
    expect(
      keys('terminal_device.paired', { terminalCode: 'POS-01', deviceId: 3, userAgent: 'Chrome' }),
    ).toEqual({ kind: 'keys', keys: [['terminals'], ['activity']] });
    expect(keys('terminal_session.changed', sessionChanged)).toEqual({
      kind: 'keys',
      keys: [['terminals'], ['cashiers'], ['staff', 'overview'], ['activity']],
    });
  });

  it('a counter event whose payload does not match its schema is invalid', () => {
    expect(keys('bill.completed', {}, billNo)).toEqual({ kind: 'invalid' });
    expect(keys('terminal_session.changed', { terminalCode: 'POS-01' })).toEqual({
      kind: 'invalid',
    });
  });

  it('ignores session.ended: it is for the counter only (06 §B.10)', () => {
    expect(
      keys('session.ended', {
        sessionId: 9,
        terminalCode: 'POS-01',
        reason: 'terminal_locked',
        message: 'Counter locked from the back office',
      }),
    ).toEqual({ kind: 'ignore' });
  });

  it('resync.required refetches everything', () => {
    expect(keys('resync.required', {})).toEqual({ kind: 'all' });
  });

  it('ignores a type it does not know (13 §7)', () => {
    expect(keys('online_order.created', {})).toEqual({ kind: 'ignore' });
  });

  it('treats inherited object names as unknown types, not as map entries', () => {
    for (const type of ['toString', 'constructor', 'hasOwnProperty', 'valueOf', '__proto__']) {
      expect(keys(type, {})).toEqual({ kind: 'ignore' });
    }
  });

  it('flags a known type whose payload breaks its schema', () => {
    expect(keys('stock.changed', { productIds: [] })).toEqual({ kind: 'invalid' });
  });
});

describe('parseEnvelope', () => {
  beforeEach(() => {
    vi.mocked(Sentry.captureMessage).mockClear();
  });

  it('parses the data line into an SseEnvelope', () => {
    const e = envelope('settings.updated', { fields: ['gstin'] });
    expect(parseEnvelope(JSON.stringify(e))).toEqual(e);
  });

  it('drops and reports bad JSON or a bad envelope, without its content', () => {
    expect(parseEnvelope('{not json')).toBeNull();
    expect(parseEnvelope('{"seq":"x","secret":"9876543210"}')).toBeNull();
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toContain('9876543210');
  });
});

describe('createInvalidator', () => {
  let client: QueryClient;
  let invalidate: MockInstance<QueryClient['invalidateQueries']>;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    client = new QueryClient();
    invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
    vi.mocked(Sentry.captureMessage).mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces a burst within 300 ms into one invalidation per key', async () => {
    const inv = createInvalidator(client);
    for (let i = 0; i < 50; i += 1) {
      inv.handle(envelope('stock.changed', { productIds: [i + 1], reason: 'sale', ref: 'B' }));
    }
    await vi.advanceTimersByTimeAsync(299);
    expect(invalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(invalidate).toHaveBeenCalledTimes(6);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['stock'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['activity'] });
  });

  it('turns resync.required into one invalidation of everything', async () => {
    const inv = createInvalidator(client);
    inv.handle(envelope('settings.updated', { fields: ['gstin'] }));
    inv.handle(envelope('resync.required', {}));
    await vi.advanceTimersByTimeAsync(300);
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith();
  });

  it('still refreshes the activity feed for unknown types (every event can add a row)', async () => {
    const inv = createInvalidator(client);
    inv.handle(envelope('online_order.created', {}));
    await vi.advanceTimersByTimeAsync(300);
    expect(invalidate.mock.calls).toEqual([[{ queryKey: ['activity'] }]]);
  });

  it('invalidateAll() refetches everything once', async () => {
    const inv = createInvalidator(client);
    inv.invalidate([['terminals']]);
    inv.invalidateAll();
    await vi.advanceTimersByTimeAsync(300);
    expect(invalidate.mock.calls).toEqual([[]]);
  });

  it('reports an invalid payload and refreshes only the activity feed', async () => {
    const inv = createInvalidator(client);
    inv.handle(envelope('product.updated', { productIds: 'all' }));
    await vi.advanceTimersByTimeAsync(300);
    expect(invalidate.mock.calls).toEqual([[{ queryKey: ['activity'] }]]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('SSE payload rejected', {
      level: 'warning',
      tags: { sse: 'product.updated' },
    });
  });

  it('extra invalidations queue into the same window', async () => {
    const inv = createInvalidator(client);
    inv.invalidate([['terminals'], ['dashboard']]);
    await vi.advanceTimersByTimeAsync(300);
    expect(invalidate.mock.calls).toEqual([
      [{ queryKey: ['terminals'] }],
      [{ queryKey: ['dashboard'] }],
    ]);
  });

  it('dispose() drops what is pending', async () => {
    const inv = createInvalidator(client);
    inv.handle(envelope('settings.updated', { fields: ['gstin'] }));
    inv.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
