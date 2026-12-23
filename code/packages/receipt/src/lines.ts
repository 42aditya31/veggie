import { businessDate, formatDate, formatInr, formatQty } from '@vp/domain';

import { RECEIPT_BRANCH, RECEIPT_WEBSITE, type ReceiptModel } from './receipt-model';

const TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});

const MODE_LABELS = { cash: 'Cash', upi: 'UPI', credit: 'Udhaar' } as const;

export interface ReceiptRows {
  /** "Branch: Sargasan". */
  branch: string;
  /** "+91 900 7575 900 · veggiepoint.in" (the phone only when Settings has one). */
  contact: string;
  cashier: string | null;
  revision: string | null;
  issuedAt: string;
  customer: string;
  lines: { name: string; left: string; right: string }[];
  items: { left: string; right: string };
  delivery: string | null;
  /** "5.00 kg": the weighed lines (kg and g); null when the bill has none. */
  totalQty: string | null;
  total: string;
  /** Null when nothing was paid (a test bill). */
  paid: string | null;
}

/**
 * Milli-kg as kilograms with 2 decimals, half up to 10 g: 5000 → "5.00 kg", 1255 → "1.26 kg".
 * Weighed quantities are milli-kg for both kg and g items (@vp/domain `formatQty`). Integers only.
 */
export function formatKg2(qtyMilli: number): string {
  const centi = Math.floor((qtyMilli + 5) / 10);
  const rest = centi % 100;
  return `${String((centi - rest) / 100)}.${String(rest).padStart(2, '0')} kg`;
}

/** The receipt's text rows (05 §D.7.2), pure and tested; the component only lays them out. */
export function receiptRows(m: ReceiptModel): ReceiptRows {
  const at = new Date(m.issuedAt);
  const weighed = m.lines.filter((l) => l.unit === 'kg' || l.unit === 'g');
  return {
    branch: `Branch: ${RECEIPT_BRANCH}`,
    contact: [m.shop.phone, RECEIPT_WEBSITE].filter((v) => v !== null && v !== '').join(' · '),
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
    totalQty:
      weighed.length === 0 ? null : formatKg2(weighed.reduce((sum, l) => sum + l.qtyMilli, 0)),
    total: formatInr(m.totalPaise),
    paid:
      m.paidModes.length === 0
        ? null
        : `Paid: ${m.paidModes.map((mode) => MODE_LABELS[mode]).join(' + ')}`,
  };
}
