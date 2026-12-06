import { fullName } from '@vp/domain';
import type { BillDetail, DeviceConfigResponse } from '@vp/pos-contracts';
import type { ReceiptModel, ReceiptPaper } from '@vp/receipt';

/** Paper width from the counter record (OD-12, fixes [Confirmed] C1 "always 80 mm"). */
export const paperOf = (device: DeviceConfigResponse): ReceiptPaper =>
  device.terminal.printerWidthMm === 58 ? '58' : '80';

/**
 * The server's bill → `ReceiptModel` (05 §D.7.3). The receipt is always built from a server
 * response, never from the cart (02 §10).
 */
export function toReceiptModel(
  bill: BillDetail,
  device: DeviceConfigResponse,
  opts: { duplicate: boolean; receiptMark?: 'REVISED' | 'VOIDED' },
): ReceiptModel {
  const { shop } = device;
  return {
    shop: {
      name: shop.name,
      // The address may hold line breaks the receipt keeps (06 D.2, Appendix Z-2).
      addressLines: shop.address.split('\n').filter((l) => l.trim() !== ''),
      phone: shop.phone === '' ? null : shop.phone,
      upiId: shop.upiId === '' ? null : shop.upiId,
      gstin: shop.gstin,
    },
    gstMode: shop.gstMode,
    billNo: bill.billNo,
    cashier: { shortName: bill.cashier.shortName, code: bill.cashier.code },
    terminalCode: bill.terminal.code,
    issuedAt: bill.createdAt,
    customerName: bill.customer.name,
    lines: bill.lines.map((l) => ({
      name: fullName(l.name, l.nameHi),
      unit: l.unit,
      qtyMilli: l.qtyMilli,
      unitPricePaise: l.unitPricePaise,
      amountPaise: l.amountPaise,
    })),
    subtotalPaise: bill.subtotalPaise,
    deliveryPaise: null,
    roundOffPaise: bill.roundOffPaise,
    totalPaise: bill.totalPaise,
    paidModes: bill.payments.net.filter((p) => p.amountPaise > 0).map((p) => p.mode),
    revision:
      bill.rev > 1
        ? {
            kind: opts.receiptMark ?? (bill.status === 'voided' ? 'VOIDED' : 'REVISED'),
            rev: bill.rev,
            originalTotalPaise: bill.originalTotalPaise ?? bill.totalPaise,
            creditNoteNo: bill.edits[0]?.creditNoteNo ?? null,
          }
        : null,
    mark: opts.duplicate ? 'DUPLICATE' : null,
  };
}
