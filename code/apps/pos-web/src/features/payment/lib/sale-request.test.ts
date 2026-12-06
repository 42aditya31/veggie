import { CreateSaleRequest } from '@vp/pos-contracts';
import { describe, expect, it } from 'vitest';

import { buildSaleRequest } from './sale-request';

const lines = [
  {
    key: 'a',
    productId: 1,
    name: 'Tomato',
    nameHi: 'Tamatar',
    unit: 'kg' as const,
    unitPricePaise: 4000,
    qtyMilli: 1500,
    entryMode: 'scale' as const,
  },
  {
    key: 'b',
    productId: 7,
    name: 'Milk',
    nameHi: null,
    unit: 'packet' as const,
    unitPricePaise: 6000,
    qtyMilli: 2000,
    entryMode: 'count' as const,
  },
];

describe('buildSaleRequest (05 §C.6.7)', () => {
  it('sends lines, payment, the shown total, the customer and print delivery', () => {
    const req = buildSaleRequest({
      txn: 'POS-01-mf3k2a-x7q2',
      lines,
      customer: { mobile: '9833344556', name: 'Asha', nameKnown: false },
      payment: { mode: 'cash', cashTenderedPaise: 50_000 },
      totalPaise: 18_000,
    });
    expect(req).toEqual({
      txn: 'POS-01-mf3k2a-x7q2',
      lines: [
        { productId: 1, qtyMilli: 1500, unitPricePaise: 4000, entryMode: 'scale' },
        { productId: 7, qtyMilli: 2000, unitPricePaise: 6000, entryMode: 'count' },
      ],
      payment: { mode: 'cash', cashTenderedPaise: 50_000 },
      expectedTotalPaise: 18_000,
      customer: { mobile: '9833344556', name: 'Asha' },
      delivery: 'print',
    });
    expect(CreateSaleRequest.safeParse(req).success).toBe(true);
  });

  it('sends no name for a known customer or when none was typed', () => {
    const base = {
      txn: 'POS-01-mf3k2a-x7q2',
      lines,
      payment: { mode: 'upi' as const },
      totalPaise: 18_000,
    };
    expect(
      buildSaleRequest({
        ...base,
        customer: { mobile: '9833344556', name: 'Asha Patil', nameKnown: true },
      }).customer,
    ).toEqual({ mobile: '9833344556' });
    expect(
      buildSaleRequest({
        ...base,
        customer: { mobile: '9833344556', name: null, nameKnown: false },
      }).customer,
    ).toEqual({ mobile: '9833344556' });
  });
});
