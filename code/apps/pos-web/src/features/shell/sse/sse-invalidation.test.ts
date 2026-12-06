import type { QueryKey } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import { handleEnvelope, POS_EVENT_TYPES, type EventContext } from './sse-invalidation';

const at = '2026-12-05T10:00:00.000Z';
const env = (type: string, payload: unknown) => ({
  seq: 1,
  type,
  at,
  entity: { type: 'x', id: '1' },
  payload,
});

function ctx(sessionId: number | null = 9412) {
  const keys: QueryKey[] = [];
  const c: EventContext = {
    invalidate: (k) => keys.push(...k),
    invalidateAll: vi.fn(),
    currentSessionId: () => sessionId,
    ended: vi.fn(),
    invalid: vi.fn(),
  };
  return { c, keys };
}

describe('SSE event → invalidation (05 §B.8.4)', () => {
  it('has a handler for every POS allowlisted event type', () => {
    expect([...POS_EVENT_TYPES].sort()).toEqual(
      [
        'bill.completed',
        'bill.customer_set',
        'bill.edited',
        'cashier.updated',
        'customer.updated',
        'product.updated',
        'session.ended',
        'settings.updated',
        'stock.changed',
        'terminal.updated',
        'terminal_session.changed',
      ].sort(),
    );
  });

  it('refreshes the catalogue on product and stock changes', () => {
    const { c, keys } = ctx();
    handleEnvelope(env('stock.changed', { reason: 'sale', productIds: [3] }), c);
    expect(keys).toContainEqual(['catalog']);
  });

  it('refreshes sign-in options and the session on cashier and counter changes', () => {
    const { c, keys } = ctx();
    handleEnvelope(
      env('terminal.updated', {
        terminalCode: 'POS-01',
        changes: ['locked'],
        assignedCashierCode: null,
        locked: true,
      }),
      c,
    );
    expect(keys).toEqual(
      expect.arrayContaining([
        ['session', 'options'],
        ['session', 'current'],
        ['device', 'config'],
      ]),
    );
  });

  it('refreshes the edited bill detail by number', () => {
    const { c, keys } = ctx();
    handleEnvelope(
      env('bill.edited', {
        billNo: 'VP-C-2627-000205',
        rev: 2,
        status: 'edited',
        deltaPaise: -6000,
        creditNoteNo: 'VP-R-2627-000044',
        settlementMode: 'upi',
        terminalCode: 'POS-01',
        cashierCode: 'CSH-001',
        businessDate: '2026-11-28',
      }),
      c,
    );
    expect(keys).toEqual(
      expect.arrayContaining([
        ['bills', 'list'],
        ['bills', 'detail', 'VP-C-2627-000205'],
        ['session', 'summary'],
      ]),
    );
  });

  it('ends the session only when session.ended names the current session (06 §B.7)', () => {
    const payload = {
      sessionId: 9412,
      terminalCode: 'POS-01',
      reason: 'terminal_locked',
      message: 'Counter locked from the back office',
    };
    const mine = ctx(9412);
    handleEnvelope(env('session.ended', payload), mine.c);
    expect(mine.c.ended).toHaveBeenCalledWith('Counter locked from the back office');
    const older = ctx(9500);
    handleEnvelope(env('session.ended', payload), older.c);
    expect(older.c.ended).not.toHaveBeenCalled();
  });

  it('refetches everything on resync.required', () => {
    const { c } = ctx();
    handleEnvelope(env('resync.required', {}), c);
    expect(c.invalidateAll).toHaveBeenCalledTimes(1);
  });

  it('drops a payload that does not match its schema, and ignores unknown types', () => {
    const { c, keys } = ctx();
    handleEnvelope(env('session.ended', { sessionId: 'x' }), c);
    expect(c.ended).not.toHaveBeenCalled();
    expect(c.invalid).toHaveBeenCalledWith('session.ended');
    handleEnvelope(env('expense.changed', {}), c);
    handleEnvelope(env('something.new', {}), c);
    expect(keys).toEqual([]);
  });
});
