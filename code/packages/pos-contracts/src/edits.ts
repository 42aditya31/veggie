import { z } from 'zod';

import { ApprovalReason, BillDetail, BillParams } from './bills';
import { CreditNoteNo, definePosEndpoint, POS_API_PREFIX, SignedPaise } from './common';

/** Bill edit / refund / collect / void #16 (06 §C.11). */

export const EDIT_REASONS = [
  'customer_changed_mind',
  'wrong_quantity',
  'wrong_item_billed',
  'damaged_not_fresh',
] as const;
export const EditReason = z.enum(EDIT_REASONS);

export const CreateBillEditRequest = z
  .object({
    /** The `rev` shown when edit mode opened. */
    expectRev: z.number().int().min(1),
    /** New quantities of existing current lines; 0 removes a line; lines left out are unchanged. */
    lines: z
      .array(
        z
          .object({
            lineNo: z.number().int().min(1),
            qtyMilli: z.number().int().min(0).max(999_999),
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .refine((lines) => new Set(lines.map((l) => l.lineNo)).size === lines.length, {
        error: 'Each line can be changed once.',
      }),
    reason: EditReason,
    /** Required when the total changes. */
    settlementMode: z.enum(['cash', 'upi', 'credit']).optional(),
    approvalPin: z
      .string()
      .regex(/^\d{4}$/, 'Enter the 4-digit PIN')
      .optional(),
  })
  .strict();
export type CreateBillEditRequest = z.infer<typeof CreateBillEditRequest>;

export const BillEditResponse = z.object({
  edit: z.object({
    toRev: z.number().int(),
    deltaPaise: SignedPaise,
    settlementMode: z.enum(['cash', 'upi', 'credit']).nullable(),
    creditNoteNo: CreditNoteNo.nullable(),
    status: z.enum(['edited', 'voided']),
    approvedByName: z.string().nullable(),
    approvalReason: ApprovalReason.nullable(),
  }),
  /** What the receipt printed after the save is marked (OD-42). */
  receiptMark: z.enum(['REVISED', 'VOIDED']),
  bill: BillDetail,
});
export type BillEditResponse = z.infer<typeof BillEditResponse>;

/** `409 BILL_REVISION_CONFLICT` details: the latest bill, shown at once. */
export const BillRevisionConflictDetails = z.object({ bill: BillDetail });

/** `422 APPROVAL_REQUIRED` details: why, and whose PIN can approve it. */
export const ApprovalRequiredDetails = z.object({
  reason: ApprovalReason,
  reasonText: z.string(),
  approverNames: z.array(z.string()),
});

export const createBillEdit = definePosEndpoint({
  method: 'POST',
  path: `${POS_API_PREFIX}/bills/{billNo}/edits`,
  request: { params: BillParams, body: CreateBillEditRequest },
  response: { 201: BillEditResponse, 200: BillEditResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'SESSION_ENDED',
    'DEVICE_NOT_PAIRED',
    'NOT_FOUND',
    'BILL_ALREADY_VOIDED',
    'BILL_REVISION_CONFLICT',
    'IDEMPOTENCY_KEY_REUSED',
    'EDIT_NO_CHANGE',
    'EDIT_ADDS_ITEM',
    'SETTLEMENT_MODE_REQUIRED',
    'SETTLEMENT_MODE_NOT_ALLOWED',
    'APPROVAL_REQUIRED',
    'APPROVAL_PIN_INVALID',
    'LOCKED',
    'BUSY_RETRY',
  ],
  auth: 'session',
  idempotency: 'header',
});
