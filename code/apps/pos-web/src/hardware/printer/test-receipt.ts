import type { DeviceConfigResponse } from '@vp/pos-contracts';
import type { ReceiptModel } from '@vp/receipt';

import { toReceiptModel } from './receipt-mapper';

/**
 * "Print test bill" (05 §C.10.3): the shop header from `GET /device`, the title, "TEST BILL", the
 * date and time, no lines, total ₹0 — at the counter's paper width.
 */
export function testReceiptModel(device: DeviceConfigResponse, now: string): ReceiptModel {
  const header = toReceiptModel(
    {
      billNo: 'VP-C-0000-000000',
      status: 'completed',
      rev: 1,
      businessDate: now.slice(0, 10),
      createdAt: now,
      editedAt: null,
      terminal: { code: device.terminal.code, name: device.terminal.name },
      cashier: { code: '', name: '', shortName: '' },
      customer: { name: '', mobile: null },
      lines: [],
      itemCount: 0,
      subtotalPaise: 0,
      roundOffPaise: 0,
      totalPaise: 0,
      originalTotalPaise: null,
      payments: { net: [], movements: [], cashTenderedPaise: null, changePaise: null },
      hasCredit: false,
      edits: [],
    },
    device,
    { duplicate: false },
  );
  return { ...header, billNo: '', cashier: null, customerName: '', testBill: true };
}
