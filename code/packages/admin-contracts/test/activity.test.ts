import { SseEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import { ActivityQuery, ActivityResponse } from '../src';
import { activityFixtures } from '../src/fixtures';

describe('the activity feed (04 #90)', () => {
  it('has example data that matches: the owner, the Manager, and an empty feed', () => {
    const f = activityFixtures;
    for (const body of [f.owner, f.manager, f.empty]) {
      expect(ActivityResponse.parse(body)).toEqual(body);
    }
  });

  it('shows the Manager the same lines, with staff payment amounts hidden', () => {
    const { owner, manager } = activityFixtures;
    expect(manager.items.map((i) => i.seq)).toEqual(owner.items.map((i) => i.seq));
    expect(owner.items.map((i) => i.text)).toContain('Salary ₹4,000 paid · Pooja Patil');
    expect(manager.items.map((i) => i.text)).toContain('Salary ₹ •••• paid · Pooja Patil');
    expect(manager.items.map((i) => i.text)).toContain('Expense ₹9,800 · Mandi & suppliers');
  });

  it('reads the types as a comma list, with 12 items a page by default', () => {
    expect(ActivityQuery.parse({ types: 'sale, edit,pos' })).toEqual({
      types: ['sale', 'edit', 'pos'],
      limit: 12,
    });
    expect(ActivityQuery.safeParse({ types: 'sale,other' }).success).toBe(false);
  });
});

describe('the live stream (04 #91)', () => {
  it('has example messages that match', () => {
    const { changed, resync } = activityFixtures.stream;
    expect(SseEnvelope.parse(changed)).toEqual(changed);
    expect(SseEnvelope.parse(resync)).toEqual(resync);
  });
});
