import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { BusinessDate, cursorPage, type CursorPage, Paise } from '../src';

describe('shared wire primitives (13 §2.1, §3)', () => {
  it('money is whole paise', () => {
    expect(Paise.safeParse(1_250).success).toBe(true);
    expect(Paise.safeParse(12.5).success).toBe(false);
  });

  it('a shop day is YYYY-MM-DD', () => {
    expect(BusinessDate.safeParse('2026-12-04').success).toBe(true);
    expect(BusinessDate.safeParse('04-12-2026').success).toBe(false);
  });
});

describe('cursorPage (13 §4)', () => {
  it('is a page of items and the cursor of the next page', () => {
    const Page = cursorPage(z.object({ id: z.number() }));
    const page: CursorPage<{ id: number }> = Page.parse({ items: [{ id: 1 }], nextCursor: null });
    expect(page).toEqual({ items: [{ id: 1 }], nextCursor: null });
    expect(Page.safeParse({ items: [] }).success).toBe(false);
  });

  it('takes extra fields, such as a summary', () => {
    const Page = cursorPage(z.number()).extend({ summary: z.object({ count: z.number() }) });
    expect(Page.parse({ items: [1], nextCursor: '1', summary: { count: 1 } }).summary.count).toBe(
      1,
    );
  });
});
