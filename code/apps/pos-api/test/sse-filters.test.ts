import { describe, expect, it } from 'vitest';

import { isForOtherTerminal } from '@/modules/events/events.routes';
import { POS_AUDIENCE, stripDenied } from '@/plugins/sse';

const frame = (type: string, payload: unknown) =>
  `id: 9\nevent: ${type}\ndata: ${JSON.stringify({ seq: 9, type, payload })}\n\n`;

describe('stripDenied (06 §B.10)', () => {
  it('drops cost, margin and PIN keys at any depth, keeps the rest', () => {
    expect(
      stripDenied({
        productId: 4,
        pricePaise: 4000,
        costPaise: 2000,
        marginPct: 100,
        nested: [{ pinHash: 'x', name: 'Tomato', CostPaise: 1 }],
      }),
    ).toEqual({ productId: 4, pricePaise: 4000, nested: [{ name: 'Tomato' }] });
  });

  it('leaves plain values alone', () => {
    expect(stripDenied(null)).toBeNull();
    expect(stripDenied('cost')).toBe('cost');
    expect(stripDenied([1, 2])).toEqual([1, 2]);
  });
});

describe('POS_AUDIENCE', () => {
  it('keeps Admin-only events away from counters', () => {
    expect(POS_AUDIENCE.has('bill.completed')).toBe(true);
    expect(POS_AUDIENCE.has('session.ended')).toBe(true);
    expect(POS_AUDIENCE.has('terminal.heartbeat_lost')).toBe(false);
    expect(POS_AUDIENCE.has('terminal_device.paired')).toBe(false);
  });
});

describe('isForOtherTerminal', () => {
  it('passes every event that is not session.ended', () => {
    expect(isForOtherTerminal(frame('bill.completed', { terminalCode: 'POS-02' }), 'POS-01')).toBe(
      false,
    );
    expect(isForOtherTerminal(': ping\n\n', 'POS-01')).toBe(false);
  });

  it('sends session.ended only to its own terminal', () => {
    expect(isForOtherTerminal(frame('session.ended', { terminalCode: 'POS-01' }), 'POS-01')).toBe(
      false,
    );
    expect(isForOtherTerminal(frame('session.ended', { terminalCode: 'POS-02' }), 'POS-01')).toBe(
      true,
    );
  });

  it('drops a session.ended it cannot read', () => {
    expect(isForOtherTerminal('id: 1\nevent: session.ended\ndata: {oops\n\n', 'POS-01')).toBe(true);
    expect(isForOtherTerminal(frame('session.ended', { other: 1 }), 'POS-01')).toBe(true);
    expect(isForOtherTerminal('id: 1\nevent: session.ended\n\n', 'POS-01')).toBe(true);
  });
});
