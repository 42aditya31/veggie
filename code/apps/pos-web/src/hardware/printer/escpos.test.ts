import type { ReceiptModel } from '@vp/receipt';
import { describe, expect, it } from 'vitest';

import { columns, encodeBitmap, encodeReceipt, needsRaster, toAscii, wrap } from './escpos';

const model: ReceiptModel = {
  shop: {
    name: 'Veggie Point',
    addressLines: ['Shop 4, Market Road', 'Pune'],
    phone: '9820012345',
    upiId: 'veggiepoint@upi',
    gstin: null,
  },
  gstMode: 'none',
  billNo: 'VP-C-2627-000004',
  cashier: { shortName: 'Ramesh', code: 'CSH-001' },
  terminalCode: 'POS-01',
  issuedAt: '2026-12-14T10:15:00.000Z',
  customerName: 'Walk-in',
  lines: [
    { name: 'Tomato (टमाटर)', unit: 'kg', qtyMilli: 750, unitPricePaise: 3900, amountPaise: 2925 },
  ],
  subtotalPaise: 2925,
  deliveryPaise: null,
  roundOffPaise: -25,
  totalPaise: 2900,
  paidModes: ['cash'],
  revision: null,
  mark: null,
};

const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);

describe('ESC/POS receipt (serial printer)', () => {
  it('prints ₹ as Rs. and drops what the code page cannot print', () => {
    expect(toAscii('₹29.25 · −₹0.25')).toBe('Rs.29.25 - -Rs.0.25');
    expect(toAscii('Tomato (टमाटर)')).toBe('Tomato');
    expect(needsRaster('Tomato (टमाटर)')).toBe(true);
    expect(needsRaster('Total ₹29 · Cash')).toBe(false);
  });

  it('wraps words and right-aligns the second column', () => {
    expect(wrap('aa bb cc', 5)).toEqual(['aa bb', 'cc']);
    expect(columns('Items 1', '₹29.25', 20)).toEqual(['Items 1     Rs.29.25']);
    expect(columns('a long left side here', 'Rs.1', 12)).toEqual([
      'a long left',
      'side here',
      '        Rs.1',
    ]);
  });

  it('lays out the bill on 48 columns, ends with a cut, and is plain ASCII', () => {
    const out = encodeReceipt(model, '80');
    const t = text(out);
    expect(t.startsWith('\x1b@')).toBe(true);
    expect(t.endsWith('\x1dVB\x00')).toBe(true);
    expect(t).toContain('VP-C-2627-000004');
    expect(t).toContain('Cashier Ramesh CSH-001 - POS-01');
    expect(t).toContain(`Tomato\n`);
    expect(t).toContain('-'.repeat(48));
    expect(t).toMatch(/TOTAL +Rs\.29\n/);
    expect(t).toContain('Paid: Cash');
    expect(t).toContain('Branch: Sargasan');
    expect(t).toContain('9820012345 - veggiepoint.in');
    expect(t).toMatch(/Total Quantity +0\.75 kg\n/);
    expect(t).not.toContain('Round off');
    expect(t).not.toContain('Thank you');
    expect([...out].every((b) => b < 0x80)).toBe(true);
  });

  it('prints a Hindi name as a picture when it can', () => {
    const img = Uint8Array.from([
      0x1d,
      0x76,
      0x30,
      0,
      72,
      0,
      1,
      0,
      ...new Array<number>(72).fill(0),
    ]);
    const out = text(encodeReceipt(model, '80', (s) => (s.startsWith('Tomato') ? img : null)));
    expect(out).toContain(text(img));
    expect(out).not.toContain('Tomato\n');
  });

  it('uses 32 columns on 58 mm paper and prints TEST BILL', () => {
    const t = text(encodeReceipt({ ...model, lines: [], testBill: true }, '58'));
    expect(t).toContain(`${'-'.repeat(32)}\n`);
    expect(t).not.toContain('-'.repeat(33));
    expect(t).toContain('TEST BILL');
  });

  it('sends an image bill in 64-row bands, then feeds and cuts', () => {
    const width = 16;
    const height = 100;
    const bits = new Uint8Array((width / 8) * height).fill(0xaa);
    const out = encodeBitmap({ width, height, bits });
    const t = text(out);
    expect(t.startsWith('\x1b@')).toBe(true);
    // GS v 0, 0, xL=2, xH=0, yL=64, yH=0 then a second band of 36 rows.
    expect([...out.subarray(5, 13)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 64, 0]);
    const second = 13 + 2 * 64;
    expect([...out.subarray(second, second + 8)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 36, 0]);
    expect(t.endsWith('\x1dVB\x00')).toBe(true);
  });
});
