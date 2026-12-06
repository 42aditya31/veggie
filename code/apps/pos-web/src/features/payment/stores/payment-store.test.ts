import { beforeEach, describe, expect, it } from 'vitest';

import { resetPaymentStore, usePaymentStore } from './payment-store';

const pay = () => usePaymentStore.getState();

beforeEach(() => {
  resetPaymentStore();
});

describe('payment store (05 §B.5.3)', () => {
  it('opens on Cash with empty amounts and a fresh txn', () => {
    pay().open('POS-01', 'fp1');
    expect(pay()).toMatchObject({
      mode: 'cash',
      tenderedRupees: '',
      splitCashRupees: '',
      submission: { status: 'idle' },
    });
    expect(pay().txn).toMatch(/^POS-01-[0-9a-z]+-[0-9a-z]{4}$/);
  });

  it('types into the tendered amount on Cash and into the cash part on Cash + UPI; keeps both on mode change', () => {
    pay().open('POS-01', 'fp1');
    pay().typeDigit('5');
    pay().typeDigit('0');
    pay().typeDigit('0');
    expect(pay().tenderedRupees).toBe('500');
    pay().setMode('split');
    pay().typeDigit('2');
    pay().backspace();
    pay().typeDigit('3');
    expect(pay().splitCashRupees).toBe('3');
    pay().setMode('upi');
    pay().typeDigit('9');
    expect(pay()).toMatchObject({ tenderedRupees: '500', splitCashRupees: '3' });
    pay().setTendered(2000);
    expect(pay().tenderedRupees).toBe('2000');
  });

  it('keeps the same txn across failures and refuses to close while submitting', () => {
    pay().open('POS-01', 'fp1');
    const txn = pay().txn;
    pay().submitting(1);
    expect(pay().close()).toBe(false);
    pay().failed('Something went wrong. Try again.', 'definitive');
    expect(pay().txn).toBe(txn);
    expect(pay().close()).toBe(true);
    expect(pay().unresolved).toBeNull();
  });

  it('remembers an unknown outcome when the panel closes (PF-OQ-10)', () => {
    pay().open('POS-01', 'fp1');
    const txn = pay().txn;
    pay().failed('Something went wrong. Try again.', 'unknown');
    pay().close();
    expect(pay().unresolved).toEqual({ txn, fingerprint: 'fp1' });
    expect(pay().txn).toBeNull();
    pay().open('POS-01', 'fp1');
    expect(pay().txn).toBe(txn);
    pay().close();
    pay().open('POS-01', 'fp2');
    expect(pay().txn).not.toBe(txn);
  });

  it('succeeded clears txn, amounts and unresolved', () => {
    pay().open('POS-01', 'fp1');
    pay().typeDigit('5');
    pay().succeeded();
    expect(pay()).toMatchObject({
      txn: null,
      tenderedRupees: '',
      unresolved: null,
      submission: { status: 'idle' },
    });
  });
});
