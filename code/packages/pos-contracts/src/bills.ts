import { MobileNumber } from '@vp/api-core';
import { z } from 'zod';

import {
  BillNo,
  BusinessDate,
  CashierRef,
  CreditNoteNo,
  CustomerMobile,
  definePosEndpoint,
  EntryMode,
  freeText,
  Instant,
  Paise,
  PaymentMode,
  POS_API_PREFIX,
  QtyMilli,
  SignedPaise,
  TerminalRef,
  Unit,
} from './common';

/** Bill DTOs and the bill endpoints #12–#15 (06 §C.8–C.10, §D.2). */

export const BillStatus = z.enum(['completed', 'edited', 'voided']);
export type BillStatus = z.infer<typeof BillStatus>;

export const BillLine = z.object({
  lineNo: z.number().int(),
  productId: z.number().int(),
  /** Snapshots at sale time: "Tomato (Tamatar)". */
  name: z.string(),
  nameHi: z.string().nullable(),
  unit: Unit,
  unitPricePaise: Paise,
  qtyMilli: QtyMilli,
  amountPaise: Paise,
  entryMode: EntryMode,
});
export type BillLine = z.infer<typeof BillLine>;

export const EDIT_REASON_LABELS = [
  'Customer changed mind',
  'Wrong quantity',
  'Wrong item billed',
  'Damaged / not fresh',
] as const;
export const ApprovalReason = z.enum(['billed_by_other', 'void', 'refund_above_limit']);

export const BillEditEntry = z.object({
  toRev: z.number().int(),
  createdAt: Instant,
  editedBy: CashierRef,
  terminal: TerminalRef,
  reason: z.enum(EDIT_REASON_LABELS),
  fromTotalPaise: Paise,
  toTotalPaise: Paise,
  deltaPaise: SignedPaise,
  /** Per product, negative = removed ("Removed Tomato 1.5 kg"). */
  changes: z.array(
    z.object({
      productId: z.number().int(),
      name: z.string(),
      unit: Unit,
      changeMilli: z.number().int(),
    }),
  ),
  settlementMode: PaymentMode.nullable(),
  creditNoteNo: CreditNoteNo.nullable(),
  approvalReason: ApprovalReason.nullable(),
  approvedByName: z.string().nullable(),
});
export type BillEditEntry = z.infer<typeof BillEditEntry>;

export const PaymentMovement = z.object({
  rev: z.number().int(),
  direction: z.enum(['sale', 'refund', 'collect']),
  mode: PaymentMode,
  amountPaise: Paise,
  businessDate: BusinessDate,
  createdAt: Instant,
});

export const BillDetail = z.object({
  billNo: BillNo,
  status: BillStatus,
  rev: z.number().int(),
  businessDate: BusinessDate,
  createdAt: Instant,
  editedAt: Instant.nullable(),
  terminal: TerminalRef,
  cashier: CashierRef,
  customer: z.object({ name: z.string(), mobile: MobileNumber.nullable() }),
  lines: z.array(BillLine),
  itemCount: z.number().int(),
  subtotalPaise: Paise,
  roundOffPaise: SignedPaise,
  totalPaise: Paise,
  /** The first edit's starting total, for the struck-through "was" total; null if never edited. */
  originalTotalPaise: Paise.nullable(),
  payments: z.object({
    /** Σ sale + collect − refund per mode; may be negative ("UPI refund ₹60"). */
    net: z.array(z.object({ mode: PaymentMode, amountPaise: SignedPaise })),
    movements: z.array(PaymentMovement),
    cashTenderedPaise: Paise.nullable(),
    changePaise: Paise.nullable(),
  }),
  hasCredit: z.boolean(),
  /** Newest first. */
  edits: z.array(BillEditEntry),
});
export type BillDetail = z.infer<typeof BillDetail>;

export const BillParams = z.object({ billNo: BillNo }).strict();

export const BILL_SCOPES = ['mine', 'counter', 'all'] as const;

/** A query value given once or repeated (`?status=a&status=b`). */
const repeated = <T extends z.ZodType>(item: T) =>
  z.preprocess(
    (value) => (value === undefined || Array.isArray(value) ? value : [value]),
    z.array(item),
  );

export const BillListQuery = z
  .object({
    scope: z.enum(BILL_SCOPES).default('mine'),
    q: z.string().trim().min(1).max(60).optional(),
    status: repeated(BillStatus).optional(),
    from: BusinessDate.optional(),
    to: BusinessDate.optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().max(200).optional(),
  })
  .strict()
  .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
    error: 'The start date is after the end date.',
    path: ['from'],
  });
export type BillListQuery = z.infer<typeof BillListQuery>;

export const BillListItem = z.object({
  billNo: BillNo,
  status: BillStatus,
  rev: z.number().int(),
  createdAt: Instant,
  businessDate: BusinessDate,
  cashier: z.object({ code: z.string(), shortName: z.string() }),
  terminal: TerminalRef,
  customerName: z.string(),
  customerMobile: MobileNumber.nullable(),
  /** Number of current lines. */
  itemCount: z.number().int(),
  /** Modes whose net is above zero ("positive parts only"). */
  paymentModes: z.array(PaymentMode),
  totalPaise: Paise,
});
export type BillListItem = z.infer<typeof BillListItem>;

export const BillListResponse = z.object({
  items: z.array(BillListItem),
  nextCursor: z.string().nullable(),
  /** The whole filtered list, voided bills left out. */
  summary: z.object({ count: z.number().int(), totalPaise: Paise }),
  /** Ignore the search. */
  scopeCounts: z.object({
    mine: z.number().int(),
    counter: z.number().int(),
    all: z.number().int(),
  }),
});
export type BillListResponse = z.infer<typeof BillListResponse>;

export const SetBillCustomerRequest = z
  .object({
    mobile: CustomerMobile,
    name: freeText(1, 80, 'Enter a name of up to 80 characters.').optional(),
  })
  .strict();
export type SetBillCustomerRequest = z.infer<typeof SetBillCustomerRequest>;

export const ReprintResponse = z.object({
  bill: BillDetail,
  duplicate: z.literal(true),
  reprintedAt: Instant,
});
export type ReprintResponse = z.infer<typeof ReprintResponse>;

const SESSION_ERRORS = ['UNAUTHENTICATED', 'SESSION_ENDED', 'DEVICE_NOT_PAIRED'] as const;

export const listBills = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/bills`,
  request: { query: BillListQuery },
  response: { 200: BillListResponse },
  errors: ['VALIDATION_FAILED', ...SESSION_ERRORS],
  auth: 'session',
});

export const getBill = definePosEndpoint({
  method: 'GET',
  path: `${POS_API_PREFIX}/bills/{billNo}`,
  request: { params: BillParams },
  response: { 200: BillDetail },
  errors: ['VALIDATION_FAILED', 'NOT_FOUND', ...SESSION_ERRORS],
  auth: 'session',
});

export const setBillCustomer = definePosEndpoint({
  method: 'POST',
  path: `${POS_API_PREFIX}/bills/{billNo}/customer`,
  request: { params: BillParams, body: SetBillCustomerRequest },
  response: { 200: BillDetail },
  errors: [
    'VALIDATION_FAILED',
    'NOT_FOUND',
    'BILL_HAS_CUSTOMER',
    'IDEMPOTENCY_KEY_REUSED',
    ...SESSION_ERRORS,
  ],
  auth: 'session',
  idempotency: 'header',
});

export const reprintBill = definePosEndpoint({
  method: 'POST',
  path: `${POS_API_PREFIX}/bills/{billNo}/reprints`,
  request: { params: BillParams, body: z.object({}).strict() },
  response: { 201: ReprintResponse },
  errors: ['VALIDATION_FAILED', 'NOT_FOUND', 'IDEMPOTENCY_KEY_REUSED', ...SESSION_ERRORS],
  auth: 'session',
  idempotency: 'header',
});
