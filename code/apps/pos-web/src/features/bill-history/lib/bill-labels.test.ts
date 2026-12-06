import { billsFixtures } from '@vp/pos-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  deltaCard,
  editCard,
  modesLabel,
  paymentLine,
  rowTime,
  saveLabel,
  successToast,
} from './bill-labels';

describe('bill labels (05 §C.8)', () => {
  it('writes the row time, with the date when it is not today', () => {
    expect(rowTime('2026-11-28T14:12:00.000Z', '2026-11-28', '2026-11-28')).toBe('7:42 PM');
    expect(rowTime('2026-11-16T14:12:00.000Z', '2026-11-16', '2026-11-28')).toBe('16/11 7:42 PM');
  });

  it('joins payment modes, or a dash', () => {
    expect(modesLabel(['cash', 'upi'])).toBe('Cash + UPI');
    expect(modesLabel([])).toBe('—');
  });

  it('writes the net payment line with refunds', () => {
    expect(
      paymentLine([
        { mode: 'cash', amountPaise: 50_000 },
        { mode: 'upi', amountPaise: -6_000 },
      ]),
    ).toBe('Cash ₹500 · UPI refund ₹60');
    expect(paymentLine([{ mode: 'cash', amountPaise: 0 }])).toBe('');
  });

  it('writes an edit history card', () => {
    const e = billsFixtures.editedDetail.edits[0];
    if (e === undefined) throw new Error('fixture');
    expect(editCard(e)).toEqual({
      title: `Rev 2 · 4:16 PM · Pooja · Counter 2`,
      change: '₹250 → ₹190',
      what: 'Removed Tomato 1.500 kg · Customer changed mind · approved by Sunita Rao',
      money: 'Refund ₹60 · Cash · credit note VP-R-2627-000045',
      tone: 'refund',
    });
  });

  it('labels the delta card and the save button', () => {
    expect(deltaCard({ changed: false, isVoid: false, deltaPaise: 0, totalPaise: 25_000 })).toEqual(
      { label: 'No changes yet', sub: 'Tap − or × to change the bill', tone: 'none' },
    );
    expect(
      deltaCard({ changed: true, isVoid: false, deltaPaise: -6_000, totalPaise: 19_000 }),
    ).toEqual({
      label: 'Refund to customer',
      sub: 'New total ₹190 · items go back to stock',
      tone: 'refund',
    });
    expect(
      deltaCard({ changed: true, isVoid: false, deltaPaise: 3_000, totalPaise: 28_000 }),
    ).toEqual({ label: 'Collect from customer', sub: 'New total ₹280', tone: 'collect' });
    expect(
      deltaCard({ changed: true, isVoid: true, deltaPaise: -25_000, totalPaise: 0 }).label,
    ).toBe('Void bill · refund');
    expect(
      deltaCard({ changed: true, isVoid: false, deltaPaise: 0, totalPaise: 25_000 }).label,
    ).toBe('No money change');
    expect(saveLabel({ changed: false, isVoid: false, deltaPaise: 0 })).toBe('Save changes');
    expect(saveLabel({ changed: true, isVoid: false, deltaPaise: -6_000 })).toBe(
      'Save · refund ₹60',
    );
    expect(saveLabel({ changed: true, isVoid: false, deltaPaise: 3_000 })).toBe(
      'Save · collect ₹30',
    );
    expect(saveLabel({ changed: true, isVoid: true, deltaPaise: -24_800 })).toBe(
      'Void bill · refund ₹248',
    );
  });

  it('writes the success toast', () => {
    const base = {
      toRev: 2,
      settlementMode: 'cash' as const,
      creditNoteNo: null,
      approvedByName: null,
      approvalReason: null,
    };
    expect(
      successToast({
        ...base,
        status: 'voided',
        deltaPaise: -24_800,
        creditNoteNo: 'VP-R-2627-000046',
      }),
    ).toBe('Bill voided · refund ₹248 in cash · VP-R-2627-000046');
    expect(
      successToast({
        ...base,
        status: 'edited',
        deltaPaise: -6_000,
        settlementMode: 'upi',
        creditNoteNo: 'VP-R-2627-000045',
      }),
    ).toBe('Saved · refund ₹60 by UPI · VP-R-2627-000045');
    expect(successToast({ ...base, status: 'edited', deltaPaise: 3_000 })).toBe(
      'Saved · collect ₹30 in cash',
    );
    expect(successToast({ ...base, status: 'edited', deltaPaise: 0, settlementMode: null })).toBe(
      'Saved · total unchanged',
    );
  });
});
