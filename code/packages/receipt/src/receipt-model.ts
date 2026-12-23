import type { Unit } from '@vp/domain';

/** Paper widths the counters use (OD-12): from the terminal record. */
export type ReceiptPaper = '80' | '58';

/**
 * The receipt document (05 §D.7.1): raw values only. The component formats them with
 * `@vp/domain`, so the POS print and the Admin preview are the same document. Each app maps its
 * own DTO to this model; this package never fetches or imports a contract.
 */
export interface ReceiptModel {
  shop: {
    /** "Veggie Point": the mono Logo is drawn above; the name is its alt text. */
    name: string;
    addressLines: readonly string[];
    phone: string | null;
    /** Footer line 2. */
    upiId: string | null;
    /** Printed only when `gstMode === 'regular'`. */
    gstin: string | null;
  };
  gstMode: 'none' | 'regular';
  billNo: string;
  cashier: { shortName: string; code: string } | null;
  terminalCode: string | null;
  /** ISO instant (bill `createdAt`), printed in Asia/Kolkata. */
  issuedAt: string;
  /** "Asha Patil" | "Walk-in". */
  customerName: string;
  lines: readonly {
    /** Full display name, "Tomato (Tamatar)". */
    name: string;
    unit: Unit;
    qtyMilli: number;
    unitPricePaise: number;
    amountPaise: number;
  }[];
  subtotalPaise: number;
  /** Admin online invoices only; the POS always sends null. */
  deliveryPaise: number | null;
  roundOffPaise: number;
  totalPaise: number;
  /** Net-positive modes: "Paid: Cash + UPI". */
  paidModes: readonly ('cash' | 'upi' | 'credit')[];
  revision: null | {
    kind: 'REVISED' | 'VOIDED';
    rev: number;
    originalTotalPaise: number;
    creditNoteNo: string | null;
  };
  mark: 'DUPLICATE' | null;
  /** "TEST BILL" body for Counter devices. */
  testBill?: boolean;
}

/**
 * Printed under the logo on every bill. Settings has no branch or website field yet, so they are
 * set here; the phone comes from Settings ("Phone printed on bills").
 */
export const RECEIPT_BRANCH = 'Sargasan';
export const RECEIPT_WEBSITE = 'veggiepoint.in';

/** The same switch the Admin preview uses ([Confirmed] "Bills now print as “Tax Invoice”"). */
export function receiptTitle(gstMode: ReceiptModel['gstMode']): 'BILL' | 'TAX INVOICE' {
  return gstMode === 'regular' ? 'TAX INVOICE' : 'BILL';
}
