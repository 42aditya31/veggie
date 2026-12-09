import type {
  BillDetailResponse,
  BillRow,
  BillStatus,
  EditLog,
  SettingsResponse,
  SettlementMode,
} from '@vp/admin-contracts';
import { formatDate, formatInr, formatQty, fullName } from '@vp/domain';
import type { ReceiptModel } from '@vp/receipt';

import { formatClock } from '@/shared/lib/labels';
import type { StatusTone } from '@/shared/ui';

const MODE_LABEL: Record<SettlementMode, string> = { cash: 'Cash', upi: 'UPI', credit: 'Udhaar' };

/**
 * Payment rule (03 C.10, fixes B12): modes with money in, " + "-joined in the order Cash, UPI,
 * Udhaar; a mode below zero (refund in another mode) is listed as "{Mode} −₹X"; all zero → "—".
 */
export function paymentLabel(p: BillRow['payments']): { text: string; refunds: string[] } {
  const nets: [SettlementMode, number][] = [
    ['cash', p.cashNetPaise],
    ['upi', p.upiNetPaise],
    ['credit', p.creditNetPaise],
  ];
  const paid = nets.filter(([, v]) => v > 0).map(([m]) => MODE_LABEL[m]);
  const refunds = nets
    .filter(([, v]) => v < 0)
    .map(([m, v]) => `${MODE_LABEL[m]} −${formatInr(-v)}`);
  return { text: paid.length === 0 && refunds.length === 0 ? '—' : paid.join(' + '), refunds };
}

/** "Type" chip: completed → "Counter", edited → "Edited", voided → "Voided" (03 C.10). */
export function billType(status: BillStatus): { label: string; tone: StatusTone } {
  switch (status) {
    case 'completed':
      return { label: 'Counter', tone: 'success' };
    case 'edited':
      return { label: 'Edited', tone: 'amber' };
    case 'voided':
      return { label: 'Voided', tone: 'danger' };
  }
}

/** "Time": the clock for today's bills; "DD-MM-YYYY" for older ones, the clock in `title`. */
export function billTimeLabel(
  row: Pick<BillRow, 'createdAt' | 'businessDate'>,
  today: string,
): { text: string; title: string | undefined } {
  const clock = formatClock(row.createdAt);
  return row.businessDate === today
    ? { text: clock, title: undefined }
    : { text: formatDate(row.businessDate), title: clock };
}

/**
 * One edit as the Billing-history log line [Confirmed shape, 03 C.15]: "Rev {toRev} · {h:mm AM} ·
 * {editor}: removed …, added … · ₹{from} → ₹{to}" + refund/collected + credit note + approver +
 * reason.
 */
export function editLogLine(e: EditLog): string {
  const changes = [
    ...e.removed.map((l) => `removed ${l.productName} ${formatQty(l.unit, l.qtyMilli)}`),
    ...e.added.map((l) => `added ${l.productName} ${formatQty(l.unit, l.qtyMilli)}`),
  ].join(', ');
  let line = `Rev ${String(e.toRev)} · ${formatClock(e.at)} · ${e.editor.shortName}: ${changes} · ${formatInr(e.fromTotalPaise)} → ${formatInr(e.toTotalPaise)}`;
  if (e.deltaPaise < 0) {
    const mode = e.settlementMode === null ? '' : ` ${MODE_LABEL[e.settlementMode]}`;
    line += ` · refund ${formatInr(-e.deltaPaise)}${mode}`;
  } else if (e.deltaPaise > 0) {
    line += ` · collected ${formatInr(e.deltaPaise)}`;
  }
  if (e.creditNoteNo !== null) line += ` · ${e.creditNoteNo}`;
  if (e.approverName !== null) line += ` · approved by ${e.approverName}`;
  if (e.reason !== '') line += ` · ${e.reason}`;
  return line;
}

/**
 * #32 + #87 → `ReceiptModel` (03 C.10): the stored POS values, never added up again (OD-34), so the
 * preview and a reprint match what the counter printed.
 */
export function toReceiptModel(
  d: BillDetailResponse,
  shop: SettingsResponse,
  opts: { duplicate: boolean },
): ReceiptModel {
  const p = d.bill.payments;
  const paidModes = (
    [
      ['cash', p.cashNetPaise],
      ['upi', p.upiNetPaise],
      ['credit', p.creditNetPaise],
    ] as const
  )
    .filter(([, v]) => v > 0)
    .map(([m]) => m);
  return {
    shop: {
      name: shop.shopName,
      addressLines: shop.shopAddress.split('\n').filter((l) => l.trim() !== ''),
      phone: shop.shopPhone === '' ? null : shop.shopPhone,
      upiId: shop.upiId === '' ? null : shop.upiId,
      gstin: shop.gstin,
    },
    gstMode: shop.gstMode,
    billNo: d.bill.billNo,
    cashier: { shortName: d.cashier.shortName, code: d.cashier.code },
    terminalCode: d.terminal.code,
    issuedAt: d.bill.createdAt,
    customerName: d.bill.customerName === '' ? 'Walk-in' : d.bill.customerName,
    lines: d.lines.map((l) => ({
      name: fullName(l.productName, l.productNameHi),
      unit: l.unit,
      qtyMilli: l.qtyMilli,
      unitPricePaise: l.unitPricePaise,
      amountPaise: l.amountPaise,
    })),
    subtotalPaise: d.subtotalPaise,
    deliveryPaise: null,
    roundOffPaise: d.roundOffPaise,
    totalPaise: d.totalPaise,
    paidModes,
    revision:
      d.bill.rev > 1 || d.bill.status === 'voided'
        ? {
            kind: d.bill.status === 'voided' ? 'VOIDED' : 'REVISED',
            rev: d.bill.rev,
            originalTotalPaise: d.firstTotalPaise ?? d.totalPaise,
            creditNoteNo: d.latestCreditNoteNo,
          }
        : null,
    mark: opts.duplicate ? 'DUPLICATE' : null,
  };
}
