import { describe, expect, it } from 'vitest';

import { approvalReasonText, approverList } from './approver-text';

describe('approval text (05 §C.8.7)', () => {
  it('joins approver names with "or"', () => {
    expect(approverList(['Sunita'])).toBe('Sunita');
    expect(approverList(['Sunita', 'Anil Shah'])).toBe('Sunita or Anil Shah');
    expect(approverList(['A', 'B', 'C'])).toBe('A, B or C');
  });

  it('says why a PIN is needed', () => {
    expect(approvalReasonText('billed_by_other', 'Pooja', 50_000)).toBe('Billed by Pooja');
    expect(approvalReasonText('void', 'Pooja', 50_000)).toBe('Removing every item voids the bill');
    expect(approvalReasonText('refund_above_limit', 'Pooja', 50_000)).toBe('Refund above ₹500');
  });
});
