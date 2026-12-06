import { deviceFixtures } from '@vp/pos-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { testReceiptModel } from './test-receipt';

describe('test receipt (05 §C.10.3)', () => {
  it('has the shop header, TEST BILL, the time, no lines and ₹0', () => {
    const m = testReceiptModel(deviceFixtures.config, '2026-12-06T10:00:00.000Z');
    expect(m).toMatchObject({
      testBill: true,
      // No bill number: the body says TEST BILL once (05 §C.10.3).
      billNo: '',
      paidModes: [],
      lines: [],
      totalPaise: 0,
      subtotalPaise: 0,
      issuedAt: '2026-12-06T10:00:00.000Z',
      terminalCode: 'POS-01',
      shop: { name: 'Veggie Point', upiId: 'veggiepoint@okaxis' },
      mark: null,
      revision: null,
    });
  });
});
