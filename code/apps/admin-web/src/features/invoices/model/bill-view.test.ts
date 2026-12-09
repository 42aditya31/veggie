import { billsFixtures, settingsFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { billTimeLabel, billType, editLogLine, paymentLabel, toReceiptModel } from './bill-view';

const [mixed, edited] = billsFixtures.list.items;
if (edited === undefined || mixed === undefined) throw new Error('fixtures');
const edit = billsFixtures.detail.bill.edits[0];
if (edit === undefined) throw new Error('fixtures');

describe('Invoices payment rule (03 C.10, fixes B12)', () => {
  it('joins the modes with money in, in the order Cash, UPI, Udhaar', () => {
    expect(paymentLabel(mixed.payments)).toEqual({ text: 'UPI + Udhaar', refunds: [] });
    expect(paymentLabel({ cashNetPaise: 500, upiNetPaise: 0, creditNetPaise: 0 }).text).toBe(
      'Cash',
    );
  });

  it('adds a refund paid in another mode, and a dash when all is zero', () => {
    expect(paymentLabel({ cashNetPaise: -2_000, upiNetPaise: 6_000, creditNetPaise: 0 })).toEqual({
      text: 'UPI',
      refunds: ['Cash −₹20'],
    });
    expect(paymentLabel({ cashNetPaise: 0, upiNetPaise: 0, creditNetPaise: 0 })).toEqual({
      text: '—',
      refunds: [],
    });
  });
});

describe('bill rows', () => {
  it('type chip per status', () => {
    expect(billType('completed')).toEqual({ label: 'Counter', tone: 'success' });
    expect(billType('edited')).toEqual({ label: 'Edited', tone: 'amber' });
    expect(billType('voided')).toEqual({ label: 'Voided', tone: 'danger' });
  });

  it('time: the clock for today, the date for older bills', () => {
    expect(billTimeLabel(edited, '2026-12-02')).toEqual({ text: '11:30 AM', title: undefined });
    expect(billTimeLabel(edited, '2026-12-05')).toEqual({ text: '02-12-2026', title: '11:30 AM' });
  });

  it('edit-log line (03 C.15 Billing history)', () => {
    expect(editLogLine(edit)).toBe(
      'Rev 2 · 1:30 PM · Ravi: removed Tomato 500 g · ₹100.50 → ₹60.50 · refund ₹40 Cash · VP-R-2627-000004 · approved by Pooja (CSH-001) · Wrong quantity',
    );
    expect(
      editLogLine({
        ...edit,
        removed: [],
        added: [{ productName: 'Onion', unit: 'kg', qtyMilli: 1_250 }],
        deltaPaise: 3_000,
        settlementMode: 'upi',
        creditNoteNo: null,
        approverName: null,
        reason: '',
      }),
    ).toBe('Rev 2 · 1:30 PM · Ravi: added Onion 1.250 kg · ₹100.50 → ₹60.50 · collected ₹30');
  });
});

describe('receipt model (03 C.10)', () => {
  it('maps the stored bill and the shop settings, with the revision and DUPLICATE marks', () => {
    const m = toReceiptModel(billsFixtures.detail, settingsFixtures.settings, { duplicate: true });
    expect(m.billNo).toBe('VP-C-2627-000213');
    expect(m.cashier).toEqual({ shortName: 'Pooja', code: 'CSH-001' });
    expect(m.terminalCode).toBe('POS-01');
    expect(m.lines[0]?.name).toBe('Tomato (टमाटर)');
    expect(m.totalPaise).toBe(6_050);
    expect(m.paidModes).toEqual(['cash']);
    expect(m.revision).toEqual({
      kind: 'REVISED',
      rev: 2,
      originalTotalPaise: 10_050,
      creditNoteNo: 'VP-R-2627-000004',
    });
    expect(m.mark).toBe('DUPLICATE');
    expect(m.shop.name).toBe(settingsFixtures.settings.shopName);
    expect(m.gstMode).toBe(settingsFixtures.settings.gstMode);
  });

  it('a voided bill prints VOIDED; a walk-in has a name', () => {
    const voided = {
      ...billsFixtures.detail,
      bill: { ...billsFixtures.detail.bill, status: 'voided' as const, customerName: '' },
    };
    const m = toReceiptModel(voided, settingsFixtures.settings, { duplicate: false });
    expect(m.revision?.kind).toBe('VOIDED');
    expect(m.customerName).toBe('Walk-in');
    expect(m.mark).toBeNull();
  });
});
