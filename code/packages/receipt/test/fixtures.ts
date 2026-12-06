import type { ReceiptModel } from '../src';

export const sale: ReceiptModel = {
  shop: {
    name: 'Veggie Point',
    addressLines: ['Shop 4, Green Market Road', 'Andheri West, Mumbai 400053'],
    phone: '+91 98200 12345',
    upiId: 'veggiepoint@okaxis',
    gstin: '27ABCDE1234F1Z5',
  },
  gstMode: 'none',
  billNo: 'VP-C-2627-000213',
  cashier: { shortName: 'Ramesh', code: 'CSH-001' },
  terminalCode: 'POS-01',
  issuedAt: '2026-11-28T14:12:00.000Z',
  customerName: 'Asha Patil',
  lines: [
    {
      name: 'Tomato (Tamatar)',
      unit: 'kg',
      qtyMilli: 1_500,
      unitPricePaise: 4_000,
      amountPaise: 6_000,
    },
    {
      name: 'Amul Milk',
      unit: 'packet',
      qtyMilli: 2_000,
      unitPricePaise: 6_000,
      amountPaise: 12_000,
    },
    { name: 'Coriander', unit: 'g', qtyMilli: 250, unitPricePaise: 2_000, amountPaise: 500 },
  ],
  subtotalPaise: 18_500,
  deliveryPaise: null,
  roundOffPaise: 0,
  totalPaise: 18_500,
  paidModes: ['cash', 'upi'],
  revision: null,
  mark: null,
};
