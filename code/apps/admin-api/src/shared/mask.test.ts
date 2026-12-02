import { describe, expect, it } from 'vitest';

import { maskAmounts, maskMobile } from './mask';

describe('maskAmounts (04 §E.5)', () => {
  it('keeps the words and hides every amount', () => {
    expect(maskAmounts('Part payment · ₹19,500 balance')).toBe('Part payment · ₹ •••• balance');
    expect(maskAmounts('Advance balance ₹802.50')).toBe('Advance balance ₹ ••••');
    expect(maskAmounts('ADV-002 · recover ₹1,00,000 × 2 months, then ₹500')).toBe(
      'ADV-002 · recover ₹ •••• × 2 months, then ₹ ••••',
    );
  });

  it('leaves text without an amount alone', () => {
    expect(maskAmounts('')).toBe('');
    expect(maskAmounts('Cash voucher')).toBe('Cash voucher');
  });
});

describe('maskMobile (04 §E.11)', () => {
  it('shows the last five digits', () => {
    expect(maskMobile('9820012345')).toBe('XXXXX12345');
  });
});
