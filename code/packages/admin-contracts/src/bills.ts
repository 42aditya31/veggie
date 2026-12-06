import { BusinessDate, cursorPage, Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint } from './common';
import { ProductUnit } from './products';

/**
 * Invoices and the Billing history (04 §C.7): read-only over the POS's bills (13 §8). Amounts are
 * the stored POS values; the Admin never adds a bill up again. Receipts are drawn by the website
 * with `@vp/receipt` from #32 and the shop settings.
 */

export const BillStatus = z.enum(['completed', 'edited', 'voided']);
export type BillStatus = z.infer<typeof BillStatus>;
export const SettlementMode = z.enum(['cash', 'upi', 'credit']);
export type SettlementMode = z.infer<typeof SettlementMode>;

const Count = z.number().int().nonnegative();
const QtyMilli = z.number().int().positive();

/** What an edit took off or put on, per product. */
const EditLineChange = z.object({ productName: z.string(), unit: ProductUnit, qtyMilli: QtyMilli });

/** One edit of a bill (`sales.bill_edits`), oldest first: the Billing-history "Rev" line. */
export const EditLog = z.object({
  toRev: z.number().int().min(2),
  at: z.iso.datetime(),
  editor: z.object({ code: z.string(), shortName: z.string() }),
  terminalCode: z.string(),
  removed: z.array(EditLineChange),
  added: z.array(EditLineChange),
  fromTotalPaise: Paise,
  toTotalPaise: Paise,
  /** `toTotalPaise − fromTotalPaise`: below 0 is money back to the customer. */
  deltaPaise: Paise,
  settlementMode: SettlementMode.nullable(),
  creditNoteNo: z.string().nullable(),
  approverName: z.string().nullable(),
  reason: z.string(),
});
export type EditLog = z.infer<typeof EditLog>;

/**
 * A bill in a list (#31). Net per mode = sales + collections − refunds over every revision: it
 * can be below 0 after a refund in another mode (the page decides how to show it).
 */
export const BillRow = z.object({
  billNo: z.string(),
  createdAt: z.iso.datetime(),
  businessDate: BusinessDate,
  status: BillStatus,
  rev: z.number().int().min(1),
  terminal: z.object({ code: z.string(), name: z.string() }),
  cashier: z.object({ code: z.string(), shortName: z.string() }),
  customerName: z.string(),
  customerMobile: z.string().nullable(),
  /** Current lines (the receipt's "Items {n}"). */
  itemCount: Count,
  payments: z.object({ cashNetPaise: Paise, upiNetPaise: Paise, creditNetPaise: Paise }),
  totalPaise: Paise,
  /** With `include=edits` (#31), and always in #32. */
  edits: z.array(EditLog).optional(),
});
export type BillRow = z.infer<typeof BillRow>;

/** `status` may repeat (`?status=completed&status=edited`). */
const Statuses = z
  .union([BillStatus, z.array(BillStatus).min(1)])
  .transform((value) => (Array.isArray(value) ? value : [value]));

const BAD_FILTER = 'Refresh and try again.';

export const BillsQuery = z
  .object({
    /** Part of the bill number or customer name, any case; 3+ digits also match the mobile. */
    q: z.string().trim().max(80).optional(),
    status: Statuses.optional(),
    /** `POS-NN` */
    terminal: z.string().min(1).max(20).optional(),
    /** `CSH-NNN` */
    cashier: z.string().min(1).max(20).optional(),
    /** Business dates, both included. */
    from: BusinessDate.optional(),
    to: BusinessDate.optional(),
    include: z.literal('edits').optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().min(1).optional(),
    /** Newest first: the only order. */
    sort: z.literal('-createdAt').default('-createdAt'),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to, {
    path: ['to'],
    error: BAD_FILTER,
  });
export type BillsQuery = z.infer<typeof BillsQuery>;

/** #31: one page, and the figures of the whole filter (the Billing-history strip). */
export const BillsResponse = cursorPage(BillRow).extend({
  summary: z.object({
    /** Bills not voided. */
    bills: Count,
    salesPaise: Paise,
    cashNetPaise: Paise,
    upiNetPaise: Paise,
    /** Credit (udhaar) net. */
    udhaarPaise: Paise,
    /** Edits on the filtered bills, voided ones included. */
    editCount: Count,
    /** Every refund paid on the filtered bills. */
    refundedPaise: Paise,
  }),
});
export type BillsResponse = z.infer<typeof BillsResponse>;

export const BillNoParams = z.object({ billNo: z.string().min(1).max(30) });

/** #32: everything the receipt and the bill drawer show. */
export const BillDetailResponse = z.object({
  bill: BillRow.required({ edits: true }),
  lines: z.array(
    z.object({
      lineNo: z.number().int().min(1),
      productId: z.number().int(),
      productName: z.string(),
      productNameHi: z.string().nullable(),
      unit: ProductUnit,
      unitPricePaise: Paise,
      qtyMilli: QtyMilli,
      amountPaise: Paise,
    }),
  ),
  subtotalPaise: Paise,
  roundOffPaise: Paise,
  totalPaise: Paise,
  /** The first edit's starting total ("WAS ₹X"); null when never edited. */
  firstTotalPaise: Paise.nullable(),
  latestCreditNoteNo: z.string().nullable(),
  payments: z.array(
    z.object({
      rev: z.number().int().min(1),
      direction: z.enum(['sale', 'refund', 'collect']),
      mode: SettlementMode,
      amountPaise: Paise,
      businessDate: BusinessDate,
      createdAt: z.iso.datetime(),
    }),
  ),
  creditNotes: z.array(
    z.object({
      cnNo: z.string(),
      amountPaise: Paise,
      mode: SettlementMode,
      createdAt: z.iso.datetime(),
    }),
  ),
  cashier: z.object({ code: z.string(), shortName: z.string(), name: z.string() }),
  terminal: z.object({ code: z.string(), name: z.string() }),
  /** Above 0: print "DUPLICATE". */
  reprintCount: Count,
});
export type BillDetailResponse = z.infer<typeof BillDetailResponse>;

/** #33: the reprint is recorded; no change to the bill. */
export const ReprintResponse = z.object({
  billNo: z.string(),
  reprintCount: z.number().int().min(1),
});
export type ReprintResponse = z.infer<typeof ReprintResponse>;

export const listBills = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/bills`,
  request: { query: BillsQuery },
  response: { 200: BillsResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'invoices:view',
});

export const getBill = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/bills/{billNo}`,
  request: { params: BillNoParams },
  response: { 200: BillDetailResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
  auth: 'invoices:view',
});

export const reprintBill = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/bills/{billNo}/reprints`,
  request: { params: BillNoParams },
  response: { 201: ReprintResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'RATE_LIMITED'],
  auth: 'invoices:reprint',
});
