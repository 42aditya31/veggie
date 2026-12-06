import { describe, expect, it } from 'vitest';

import { appendRupeeDigit, cashOutcome, splitAmounts } from './cash';

describe('cash amounts (05 §C.6.3, §C.6.5)', () => {
  it('types digits only, at most 6, without leading zeros', () => {
    expect(appendRupeeDigit('', '0')).toBe('');
    expect(appendRupeeDigit('50', '0')).toBe('500');
    expect(appendRupeeDigit('999999', '1')).toBe('999999');
  });

  it('says what is still due or what to return', () => {
    expect(cashOutcome('', 24_800)).toEqual({
      tenderedPaise: 0,
      short: true,
      duePaise: 24_800,
      returnPaise: 0,
    });
    expect(cashOutcome('200', 24_800)).toEqual({
      tenderedPaise: 20_000,
      short: true,
      duePaise: 4_800,
      returnPaise: 0,
    });
    expect(cashOutcome('500', 24_800)).toEqual({
      tenderedPaise: 50_000,
      short: false,
      duePaise: 0,
      returnPaise: 25_200,
    });
    expect(cashOutcome('248', 24_800).short).toBe(false);
  });

  it('caps the cash part of a split at the total; UPI takes the rest', () => {
    expect(splitAmounts('200', 24_800)).toEqual({ cashPaise: 20_000, upiPaise: 4_800 });
    expect(splitAmounts('300', 24_800)).toEqual({ cashPaise: 24_800, upiPaise: 0 });
    expect(splitAmounts('', 24_800)).toEqual({ cashPaise: 0, upiPaise: 24_800 });
  });

  it('reads the entry as text, never as a float: empty or unreadable is ₹0', () => {
    expect(cashOutcome('', 100).tenderedPaise).toBe(0);
    expect(cashOutcome('x', 100)).toEqual({
      tenderedPaise: 0,
      short: true,
      duePaise: 100,
      returnPaise: 0,
    });
    expect(splitAmounts('x', 500)).toEqual({ cashPaise: 0, upiPaise: 500 });
  });
});
