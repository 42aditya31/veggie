import { billsFixtures, deviceFixtures } from '@vp/pos-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { paperOf, toReceiptModel } from './receipt-mapper';

describe('receipt mapper (05 §D.7.3)', () => {
  it('builds the model from the server bill and the device config', () => {
    const m = toReceiptModel(billsFixtures.detail, deviceFixtures.config, { duplicate: false });
    expect(m.shop).toEqual({
      name: 'Veggie Point',
      addressLines: ['Shop 4, Green Market Road', 'Andheri West, Mumbai 400053'],
      phone: '+91 98200 12345',
      upiId: 'veggiepoint@okaxis',
      gstin: null,
    });
    expect(m).toMatchObject({
      gstMode: 'none',
      billNo: 'VP-C-2627-000205',
      cashier: { shortName: 'Ramesh', code: 'CSH-001' },
      terminalCode: 'POS-01',
      customerName: 'Asha Patil',
      totalPaise: billsFixtures.detail.totalPaise,
      revision: null,
      mark: null,
      deliveryPaise: null,
    });
    expect(m.lines[0]?.name).toBe('Tomato (Tamatar)');
    expect(m.paidModes).toEqual(
      billsFixtures.detail.payments.net.filter((p) => p.amountPaise > 0).map((p) => p.mode),
    );
  });

  it('marks a reprint DUPLICATE and an edited bill REVISED with its credit note', () => {
    const m = toReceiptModel(billsFixtures.editedDetail, deviceFixtures.config, {
      duplicate: true,
    });
    expect(m.mark).toBe('DUPLICATE');
    expect(m.revision).toEqual({
      kind: 'REVISED',
      rev: 2,
      originalTotalPaise: 25_000,
      creditNoteNo: billsFixtures.editedDetail.edits[0]?.creditNoteNo ?? null,
    });
  });

  it('reads the paper width from the counter (OD-12)', () => {
    expect(paperOf(deviceFixtures.config)).toBe('80');
    expect(
      paperOf({
        ...deviceFixtures.config,
        terminal: { ...deviceFixtures.config.terminal, printerWidthMm: 58 },
      }),
    ).toBe('58');
  });
});
