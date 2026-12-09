import { dayCloseFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  canApprove,
  closedBanner,
  countTotals,
  differenceBanner,
  EMPTY_COUNTS,
  expectedRows,
  parseCount,
  paymentKpis,
  reasonLabel,
} from './day-close';

const closed = dayCloseFixtures.closedDay.close;

describe('drawer count (03 C.11)', () => {
  it('adds notes and coins separately', () => {
    expect(countTotals(closed.denominations)).toEqual({
      notesPaise: 1_089_000,
      coinsPaise: 0,
      countedPaise: 1_089_000,
    });
    expect(countTotals({ ...EMPTY_COUNTS, '5': 3, '2': 1, '1': 4 })).toEqual({
      notesPaise: 0,
      coinsPaise: 2_100,
      countedPaise: 2_100,
    });
  });

  it('a typed count is a whole number, never below 0 [Confirmed clamp]', () => {
    expect(parseCount('7')).toBe(7);
    expect(parseCount('-3')).toBe(0);
    expect(parseCount('2.9')).toBe(2);
    expect(parseCount('')).toBe(0);
    expect(parseCount('abc')).toBe(0);
    expect(parseCount('999999')).toBe(100_000);
  });
});

describe('expected vs counted', () => {
  it('perfect, short or excess', () => {
    expect(differenceBanner(10_000, 10_000)).toEqual({
      tone: 'success',
      text: 'Perfect close · counted matches expected',
    });
    expect(differenceBanner(8_000, 10_000)).toEqual({ tone: 'amber', text: 'Short ₹20' });
    expect(differenceBanner(12_550, 10_000)).toEqual({ tone: 'info', text: 'Excess ₹25.50' });
  });

  it('approve needs a zero difference or a reason (E18)', () => {
    expect(canApprove(0, null)).toBe(true);
    expect(canApprove(-2_000, null)).toBe(false);
    expect(canApprove(-2_000, 'counting_error')).toBe(true);
  });

  it('"How it\'s worked out" rows, float first', () => {
    expect(expectedRows(dayCloseFixtures.openDay.expected, 200_000)).toEqual([
      { label: 'Opening float', value: '₹2,000' },
      { label: 'Cash sales', value: '₹8,400' },
      { label: 'Cash collected on bill edits', value: '₹50' },
      { label: 'Udhaar received in cash', value: '₹500' },
      { label: 'Refunds in cash', value: '−₹40' },
    ]);
  });

  it('reason labels', () => {
    expect(reasonLabel('wrong_change')).toBe('Wrong change given');
    expect(reasonLabel('petty_expense')).toBe('Petty expense');
    expect(reasonLabel('counting_error')).toBe('Counting error');
    expect(reasonLabel('other')).toBe('Other');
  });
});

describe('closed banner (03 C.11)', () => {
  it('a short close names the reason and the real approver', () => {
    expect(closedBanner(closed, '2026-12-02')).toEqual({
      perfect: false,
      title: 'Day closed · 02-12-2026',
      sub: 'Expected ₹10,910 · counted ₹10,890 · short ₹20 (Wrong change given) · approved by Ramesh Patel',
    });
  });

  it('a perfect close', () => {
    const perfect = {
      ...closed,
      countedCashPaise: closed.expectedCashPaise,
      differencePaise: 0,
      differenceReason: null,
    };
    expect(closedBanner(perfect, '2026-12-02')).toEqual({
      perfect: true,
      title: 'Perfect close · 02-12-2026',
      sub: 'Expected ₹10,910 · counted ₹10,910 · approved by Ramesh Patel',
    });
  });
});

describe('KPI cards', () => {
  it('reads the payments summary', () => {
    expect(paymentKpis(dayCloseFixtures.paymentsSummary)).toEqual([
      { label: 'Cash', value: '₹8,910', sub: 'counter sales + udhaar received', tone: 'default' },
      { label: 'UPI', value: '₹3,120', sub: 'veggiepoint@okaxis', tone: 'default' },
      { label: 'Total collected', value: '₹12,030', sub: 'cash + UPI today', tone: 'default' },
      { label: 'Udhaar given', value: '₹0', sub: 'added to credit book today', tone: 'default' },
    ]);
  });
});
