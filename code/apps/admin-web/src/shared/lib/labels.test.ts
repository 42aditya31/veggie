import { describe, expect, it } from 'vitest';

import { formatClock, wastageReasonLabel } from './labels';

describe('wastageReasonLabel (03 C.8 reason chips)', () => {
  it('maps every wire reason to its chip label', () => {
    expect(
      (['spoiled', 'damaged', 'free_sample', 'count_correction', 'self_use'] as const).map(
        wastageReasonLabel,
      ),
    ).toEqual(['Spoiled', 'Damaged', 'Free sample', 'Count correction', 'Self use']);
  });
});

describe('formatClock', () => {
  it('shows the shop time as "3:42 PM"', () => {
    expect(formatClock('2026-12-04T10:12:00.000Z')).toBe('3:42 PM');
    expect(formatClock('2026-12-04T03:35:00.000Z')).toBe('9:05 AM');
  });
});
