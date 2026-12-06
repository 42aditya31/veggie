import { businessDate, formatDate, formatInr, formatQty, formatSignedInr } from '@vp/domain';

import type { ReceiptModel } from './receipt-model';

const TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});

const MODE_LABELS = { cash: 'Cash', upi: 'UPI', credit: 'Udhaar' } as const;

export interface ReceiptRows {
  cashier: string | null;
  revision: string | null;
  issuedAt: string;
  customer: string;
  lines: { name: string; left: string; right: string }[];
  items: { left: string; right: string };
  delivery: string | null;
  roundOff: string;
  total: string;
  /** Null when nothing was paid (a test bill). */
  paid: string | null;
}

/** The receipt's text rows (05 §D.7.2), pure and tested; the component only lays them out. */
export function receiptRows(m: ReceiptModel): ReceiptRows {
  const at = new Date(m.issuedAt);
  return {
    cashier:
      m.cashier === null
        ? null
        : `Cashier ${m.cashier.shortName} ${m.cashier.code}${m.terminalCode === null ? '' : ` · ${m.terminalCode}`}`,
    revision:
      m.revision === null
        ? null
        : `${m.revision.kind === 'VOIDED' ? 'VOIDED' : 'REVISED BILL'} · REV ${String(m.revision.rev)} · WAS ${formatInr(m.revision.originalTotalPaise)}${m.revision.creditNoteNo === null ? '' : ` · CN ${m.revision.creditNoteNo}`}`,
    issuedAt: `${formatDate(businessDate(at))} ${TIME.format(at)}`,
    customer: m.customerName,
    lines: m.lines.map((l) => ({
      name: l.name,
      left: `${formatQty(l.unit, l.qtyMilli)} x ${formatInr(l.unitPricePaise)}`,
      right: formatInr(l.amountPaise, { decimals: 2 }),
    })),
    items: {
      left: `Items ${String(m.lines.length)}`,
      right: formatInr(m.subtotalPaise, { decimals: 2 }),
    },
    delivery: m.deliveryPaise === null ? null : formatInr(m.deliveryPaise, { decimals: 2 }),
    roundOff: formatSignedInr(m.roundOffPaise, { decimals: 2 }),
    total: formatInr(m.totalPaise),
    paid:
      m.paidModes.length === 0
        ? null
        : `Paid: ${m.paidModes.map((mode) => MODE_LABELS[mode]).join(' + ')}`,
  };
}
