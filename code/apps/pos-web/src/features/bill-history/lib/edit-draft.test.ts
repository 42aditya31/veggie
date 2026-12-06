import { billsFixtures } from '@vp/pos-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { changedLines, defaultSettlement, stepFor, stepQty } from './edit-draft';

const bill = billsFixtures.detail;

describe('edit steps (05 §C.8.6, fixes B8)', () => {
  it('steps 500 milli for kg, 250 for g, 1000 for counted', () => {
    expect(stepFor('kg')).toBe(500);
    expect(stepFor('g')).toBe(250);
    expect(stepFor('dozen')).toBe(1_000);
  });

  it('adds and subtracts in integer milli, never below 0', () => {
    expect(stepQty(1_235, 'kg', 1)).toBe(1_735);
    expect(stepQty(250, 'kg', -1)).toBe(0);
    expect(stepQty(2_000, 'piece', -1)).toBe(1_000);
  });
});

describe('the edit request (05 §C.8.9)', () => {
  it('sends only the changed lines, 0 for removed', () => {
    expect(changedLines(bill, { 1: 0, 2: 2_000, 3: 2_500 })).toEqual([
      { lineNo: 1, qtyMilli: 0 },
      { lineNo: 3, qtyMilli: 2_500 },
    ]);
  });
});

describe('settlement default (05 §C.8.6, [Confirmed] L314)', () => {
  it('is Cash for a cash or mixed sale and UPI for a UPI-only sale', () => {
    expect(defaultSettlement(bill)).toBe('cash');
    const upi = {
      ...bill,
      payments: {
        ...bill.payments,
        movements: bill.payments.movements.map((m) => ({ ...m, mode: 'upi' as const })),
      },
    };
    expect(defaultSettlement(upi)).toBe('upi');
    expect(defaultSettlement({ ...bill, hasCredit: true })).toBe('credit');
  });
});
