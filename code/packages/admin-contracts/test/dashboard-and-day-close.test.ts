import { describe, expect, it } from 'vitest';

import {
  AttentionResponse,
  ReopenDayCloseRequest,
  ReopenDayCloseResponse,
  reopenDayClose,
} from '../src';
import { dashboardFixtures, dayCloseFixtures } from '../src/fixtures';

describe('attention and reopening (04 #5, #38)', () => {
  it('has example data that matches', () => {
    expect(() => AttentionResponse.parse(dashboardFixtures.attentionResponse)).not.toThrow();
    expect(() => ReopenDayCloseResponse.parse(dayCloseFixtures.reopenResponse)).not.toThrow();
    expect(AttentionResponse.safeParse({ items: [{ kind: 'gossip' }] }).success).toBe(false);
  });

  it('keeps reopening to the owner and limits its reason', () => {
    expect(reopenDayClose.auth).toBe('day_close:reopen');
    expect(ReopenDayCloseRequest.safeParse({}).success).toBe(true);
    expect(ReopenDayCloseRequest.safeParse({ reason: 'x'.repeat(121) }).success).toBe(false);
  });
});
