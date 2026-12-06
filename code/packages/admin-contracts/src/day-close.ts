import { BusinessDate, Paise } from '@vp/api-core';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, tooLongMessage } from './common';

/**
 * Payments and day close (04 §C.8): the day's money from the POS payments (#34, #35), counting
 * and closing a business date (#36, #37) and reopening it (#38). One close per business date.
 */

export const DayCloseDateParams = z.object({ date: z.iso.date() });

/** #34, #35: a business date, today when left out. */
export const PaymentsDateQuery = z.object({ date: BusinessDate.optional() });
export type PaymentsDateQuery = z.infer<typeof PaymentsDateQuery>;

/** "Payments" KPIs (#34). Cash = cash net + udhaar cash receipts; total = cash + UPI. */
export const PaymentsSummaryResponse = z.object({
  businessDate: BusinessDate,
  cashPaise: Paise,
  upiPaise: Paise,
  totalCollectedPaise: Paise,
  /** Credit sales of the day (0 in v1, OD-07). */
  udhaarGivenPaise: Paise,
  udhaarCashReceivedPaise: Paise,
  upiId: z.string(),
});
export type PaymentsSummaryResponse = z.infer<typeof PaymentsSummaryResponse>;

/** "UPI received today" (#35): newest first, at most 1 000; the bill number is the reference. */
export const UpiReceiptsResponse = z.object({
  items: z.array(
    z.object({
      billNo: z.string(),
      at: z.iso.datetime(),
      amountPaise: Paise,
      direction: z.enum(['sale', 'collect']),
    }),
  ),
  summary: z.object({ count: z.number().int().nonnegative(), totalPaise: Paise }),
});
export type UpiReceiptsResponse = z.infer<typeof UpiReceiptsResponse>;

/** Notes ₹500…₹10 and coins ₹5…₹1: how many of each were counted. */
const NoteCount = z.number().int().min(0).max(100_000);
export const Denominations = z.object({
  '500': NoteCount,
  '200': NoteCount,
  '100': NoteCount,
  '50': NoteCount,
  '20': NoteCount,
  '10': NoteCount,
  '5': NoteCount,
  '2': NoteCount,
  '1': NoteCount,
});
export type Denominations = z.infer<typeof Denominations>;

/** The reason chips; "Other" has no free text. */
export const DifferenceReason = z.enum([
  'wrong_change',
  'petty_expense',
  'counting_error',
  'other',
]);
export type DifferenceReason = z.infer<typeof DifferenceReason>;

const UserRef = z.object({ id: z.number().int(), name: z.string() });

/** A stored close: its figures are frozen when approved. */
export const DayClose = z.object({
  openingFloatPaise: Paise,
  expectedCashPaise: Paise,
  countedCashPaise: Paise,
  denominations: Denominations,
  /** counted − expected: below 0 is short, above 0 excess. */
  differencePaise: Paise,
  differenceReason: DifferenceReason.nullable(),
  upiTotalPaise: Paise,
  approvedBy: UserRef,
  approvedAt: z.iso.datetime(),
  reopenedBy: UserRef.nullable(),
  reopenedAt: z.iso.datetime().nullable(),
  reopenReason: z.string().nullable(),
});
export type DayClose = z.infer<typeof DayClose>;

export const DayCloseStatus = z.enum(['open', 'closed', 'reopened']);
export type DayCloseStatus = z.infer<typeof DayCloseStatus>;

/** #36: what the drawer counts against, and the stored close if any. */
export const DayCloseResponse = z.object({
  businessDate: BusinessDate,
  status: DayCloseStatus,
  /** Live from the POS payments; the website adds the typed float for the preview. */
  expected: z.object({
    cashSalesPaise: Paise,
    cashCollectsPaise: Paise,
    cashRefundsPaise: Paise,
    udhaarCashReceiptsPaise: Paise,
    expectedExcludingFloatPaise: Paise,
  }),
  /** The float of the latest earlier close, else ₹2,000. */
  suggestedOpeningFloatPaise: Paise,
  close: DayClose.nullable(),
  version: z.number().int().nonnegative().nullable(),
});
export type DayCloseResponse = z.infer<typeof DayCloseResponse>;

/** "Approve day close" (#37). The server works out expected, counted and the difference. */
export const ApproveDayCloseRequest = z.object({
  businessDate: BusinessDate,
  openingFloatPaise: z.number().int().min(0).max(10_000_000),
  denominations: Denominations,
  /** Needed when the difference is not 0 (422 `DAY_CLOSE_REASON_REQUIRED`). */
  differenceReason: DifferenceReason.optional(),
});
export type ApproveDayCloseRequest = z.infer<typeof ApproveDayCloseRequest>;

export const ApproveDayCloseResponse = DayClose.extend({ status: z.literal('closed') });
export type ApproveDayCloseResponse = z.infer<typeof ApproveDayCloseResponse>;

export const ReopenDayCloseRequest = z.object({
  /** The design has no input for it, but the column keeps one. */
  reason: freeText(0, 120, tooLongMessage(120)).optional(),
});
export type ReopenDayCloseRequest = z.infer<typeof ReopenDayCloseRequest>;

export const ReopenDayCloseResponse = z.object({
  businessDate: z.iso.date(),
  status: z.literal('reopened'),
  reopenedBy: UserRef,
  reopenedAt: z.iso.datetime(),
});
export type ReopenDayCloseResponse = z.infer<typeof ReopenDayCloseResponse>;

export const getPaymentsSummary = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/payments/summary`,
  request: { query: PaymentsDateQuery },
  response: { 200: PaymentsSummaryResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'day_close:approve',
});

export const listUpiReceipts = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/payments/upi-receipts`,
  request: { query: PaymentsDateQuery },
  response: { 200: UpiReceiptsResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'day_close:approve',
});

/** `date` after today: 400. */
export const getDayClose = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/day-closes/{date}`,
  request: { params: DayCloseDateParams },
  response: { 200: DayCloseResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'day_close:approve',
});

export const approveDayClose = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/day-closes`,
  request: { body: ApproveDayCloseRequest },
  response: { 201: ApproveDayCloseResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'DAY_ALREADY_CLOSED',
    'DAY_CLOSE_REASON_REQUIRED',
    'IDEMPOTENCY_KEY_REUSED',
  ],
  auth: 'day_close:approve',
  idempotency: 'header',
});

/** "Reopen · owner only" (#38). */
export const reopenDayClose = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/day-closes/{date}/reopen`,
  request: { params: DayCloseDateParams, body: ReopenDayCloseRequest },
  response: { 200: ReopenDayCloseResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'DAY_NOT_CLOSED'],
  auth: 'day_close:reopen',
});
