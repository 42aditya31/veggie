import { describe, expect, it } from 'vitest';

import { receiptRows, receiptTitle } from '../src';
import { sale } from './fixtures';

describe('receiptTitle (05 §D.7.2, OD-14)', () => {
  it('is BILL without GST and TAX INVOICE under regular GST', () => {
    expect(receiptTitle('none')).toBe('BILL');
    expect(receiptTitle('regular')).toBe('TAX INVOICE');
  });
});

describe('receipt rows (05 §D.7.2, Admin v3 L224–237)', () => {
  const rows = receiptRows(sale);

  it('names the cashier and counter, and the date and time in India', () => {
    expect(rows.cashier).toBe('Cashier Ramesh CSH-001 · POS-01');
    expect(rows.issuedAt).toBe('28-11-2026 7:42 PM');
    expect(rows.customer).toBe('Asha Patil');
  });

  it('writes each line as name, then "qty x rate" and the amount', () => {
    expect(rows.lines).toEqual([
      { name: 'Tomato (Tamatar)', left: '1.500 kg x ₹40', right: '₹60.00' },
      { name: 'Amul Milk', left: '2 pkt x ₹60', right: '₹120.00' },
      { name: 'Coriander', left: '250 g x ₹20', right: '₹5.00' },
    ]);
  });

  it('totals: items, round off, TOTAL, paid modes', () => {
    expect(rows.items).toEqual({ left: 'Items 3', right: '₹185.00' });
    expect(rows.delivery).toBeNull();
    expect(rows.roundOff).toBe('+₹0.00');
    expect(rows.total).toBe('₹185');
    expect(rows.paid).toBe('Paid: Cash + UPI');
    expect(receiptRows({ ...sale, paidModes: ['credit'] }).paid).toBe('Paid: Udhaar');
    // A test bill has no payment: no empty "Paid:" line (05 §C.10.3).
    expect(receiptRows({ ...sale, paidModes: [] }).paid).toBeNull();
  });

  it('prints the revision line of an edited or voided bill (OD-42)', () => {
    const revised = receiptRows({
      ...sale,
      revision: {
        kind: 'REVISED',
        rev: 2,
        originalTotalPaise: 25_000,
        creditNoteNo: 'VP-R-2627-000044',
      },
    });
    expect(revised.revision).toBe('REVISED BILL · REV 2 · WAS ₹250 · CN VP-R-2627-000044');
    const voided = receiptRows({
      ...sale,
      revision: { kind: 'VOIDED', rev: 3, originalTotalPaise: 25_000, creditNoteNo: null },
    });
    expect(voided.revision).toBe('VOIDED · REV 3 · WAS ₹250');
    expect(rows.revision).toBeNull();
  });

  it('leaves out the cashier line when there is none, and shows Delivery when given', () => {
    const online = receiptRows({
      ...sale,
      cashier: null,
      terminalCode: null,
      deliveryPaise: 3_000,
    });
    expect(online.cashier).toBeNull();
    expect(online.delivery).toBe('₹30.00');
  });
});
