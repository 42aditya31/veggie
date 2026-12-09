import { customersFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  billLine,
  confirmLabel,
  customerTags,
  headerSub,
  ledgerAmount,
  limitLine,
  QUICK_AMOUNTS,
  receivedPaise,
  statTiles,
} from './customer-view';

const now = new Date('2026-12-02T07:00:00.000Z');
const firstBill = customersFixtures.bills.items[0];
if (firstBill === undefined) throw new Error('fixture');

describe('customer labels (03 C.9)', () => {
  it('type tags: every tag but "online"', () => {
    expect(customerTags(['counter', 'udhaar', 'weekly', 'online'])).toEqual([
      { label: 'Counter', tone: 'success' },
      { label: 'Udhaar', tone: 'amber' },
      { label: 'Weekly', tone: 'info' },
    ]);
  });

  it('header line: mobile, then pincode when there is one', () => {
    expect(headerSub('9820011111', '400703')).toBe('+91 98200 11111 · 400703');
    expect(headerSub('9820011111', '')).toBe('+91 98200 11111');
  });

  it('stat tiles [Confirmed labels]', () => {
    expect(statTiles(customersFixtures.detail.stats)).toEqual([
      { label: 'Lifetime', value: '₹5,400' },
      { label: 'Udhaar due', value: '₹1,200' },
      { label: 'Counter visits', value: '9' },
      { label: 'Average bill', value: '₹600' },
    ]);
  });

  it('limit line and bar', () => {
    expect(limitLine(200_000, 120_000)).toEqual({ text: 'Limit ₹2,000', percent: 60 });
    expect(limitLine(null, 120_000)).toEqual({ text: 'No limit set', percent: null });
    expect(limitLine(100_000, 150_000).percent).toBe(100);
  });

  it('ledger amounts: + adds to the due (amber), − takes off (green)', () => {
    expect(ledgerAmount(170_000)).toEqual({ text: '+₹1,700', tone: 'amber' });
    expect(ledgerAmount(-50_000)).toEqual({ text: '−₹500', tone: 'success' });
  });

  it('bill history line: relative time and the payment modes', () => {
    expect(billLine(firstBill, now)).toEqual({
      title: 'Counter bill VP-C-2627-000213',
      sub: '1 h 0 m ago · Cash',
      amount: '₹60.50',
    });
    expect(
      billLine(
        {
          billNo: 'X',
          createdAt: '2026-12-02T06:59:00.000Z',
          totalPaise: 100,
          status: 'completed',
          modes: ['cash', 'upi', 'credit'],
        },
        now,
      ).sub,
    ).toBe('1 min ago · Cash + UPI + Udhaar');
  });
});

describe('receive payment (03 C.9, E6)', () => {
  it('quick amounts and "Full" = the due', () => {
    expect(QUICK_AMOUNTS).toEqual([50_000, 100_000, 150_000]);
  });

  it('the button shows the capped amount before sending', () => {
    expect(confirmLabel(null, 120_000)).toBe('Confirm payment');
    expect(confirmLabel(50_000, 120_000)).toBe('Confirm payment · ₹500');
    expect(confirmLabel(150_000, 120_000)).toBe('Confirm payment · ₹1,200');
    expect(receivedPaise(150_000, 120_000)).toBe(120_000);
  });
});
