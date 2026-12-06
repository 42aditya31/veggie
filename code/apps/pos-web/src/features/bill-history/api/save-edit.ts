import * as Sentry from '@sentry/react';
import type { QueryClient } from '@tanstack/react-query';
import { needsApproval } from '@vp/domain';
import {
  ApprovalRequiredDetails,
  type BillDetail,
  BillRevisionConflictDetails,
  type BillEditResponse,
  createBillEdit,
  type CreateBillEditRequest,
} from '@vp/pos-contracts';
import { z } from 'zod';

import { type EditDraft, playSound, useUiStore } from '@/features/shell';
import { paperOf, printReceipt, toReceiptModel } from '@/hardware/printer';
import { GENERIC_MESSAGE, isApiError, isNoAnswer } from '@/shared/api/api-error';
import { request } from '@/shared/api/client';
import { ensureDeviceConfig } from '@/shared/api/queries';
import { billKeys, catalogKeys, sessionKeys } from '@/shared/api/query-keys';
import { isRetryableCommand } from '@/shared/api/retry';

import { successToast } from '../lib/bill-labels';
import { changedLines, defaultSettlement } from '../lib/edit-draft';
import { editPreview } from '../lib/edit-preview';

export interface Me {
  role: 'cashier' | 'manager';
  code: string;
  /** `GET /session` `edit.limitPaise`. */
  limitPaise: number;
  approverNames: readonly string[];
}

export interface EditDeps {
  qc: QueryClient;
  connectivity: { reportFailure: () => void };
  bill: BillDetail;
  me: Me;
}

const PIN_NEEDED = 'Enter the manager PIN to save';
const InProgress = z.object({ inProgress: z.literal(true) });

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** The approval the preview predicts (05 §C.8.7) — the server re-runs the same rule and decides. */
export function predictedApproval(bill: BillDetail, draft: EditDraft, me: Me) {
  const p = editPreview(bill, draft.qtyByLine);
  if (!p.changed) return null;
  return needsApproval({
    actorRole: me.role,
    actorCashierCode: me.code,
    billCashierCode: bill.cashier.code,
    isVoid: p.isVoid,
    refundPaise: Math.max(0, -p.deltaPaise),
    limitPaise: me.limitPaise,
  });
}

function draftNow(): EditDraft | null {
  const h = useUiStore.getState().history;
  return h.kind === 'edit' ? h.draft : null;
}

/** One press, same key on every automatic retry; an in-progress twin waits 1 s (05 §B.7.3). */
async function send(
  billNo: string,
  body: CreateBillEditRequest,
  key: string,
): Promise<BillEditResponse> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await request(createBillEdit, {
        params: { billNo },
        body,
        idempotencyKey: key,
        timeoutMs: 10_000,
      });
    } catch (error) {
      const inProgress =
        isApiError(error) &&
        error.code === 'IDEMPOTENCY_KEY_REUSED' &&
        InProgress.safeParse(error.details).success;
      if ((!isRetryableCommand(error) && !inProgress) || attempt === 3) throw error;
      await sleep(inProgress ? 1_000 : attempt * 1_000);
    }
  }
}

async function printEdit(qc: QueryClient, res: BillEditResponse): Promise<void> {
  try {
    const device = await ensureDeviceConfig(qc);
    const result = await printReceipt({
      model: toReceiptModel(res.bill, device, { duplicate: false, receiptMark: res.receiptMark }),
      paper: paperOf(device),
      purpose: 'edit',
    });
    if (!result.ok)
      useUiStore.getState().toast('Printer not found. Check the printer and try again.');
  } catch {
    useUiStore.getState().toast('Printer not found. Check the printer and try again.');
  }
}

/** Save / Enter in edit mode (05 §C.8.9). */
export async function saveEdit({ qc, connectivity, bill, me }: EditDeps): Promise<void> {
  const draft = draftNow();
  if (draft === null || draft.saving) return;
  const ui = useUiStore.getState;
  const preview = editPreview(bill, draft.qtyByLine);
  if (!preview.changed) return;
  const pinShown = predictedApproval(bill, draft, me) !== null || draft.approval !== null;
  if (pinShown && draft.pin.length < 4) {
    playSound('bop');
    ui().patchDraft({
      pinMessage: { text: PIN_NEEDED, tone: 'error' },
      pinShake: draft.pinShake + 1,
    });
    return;
  }
  const body: CreateBillEditRequest = {
    expectRev: draft.expectRev,
    lines: changedLines(bill, draft.qtyByLine),
    reason: draft.reason,
    ...(preview.deltaPaise !== 0
      ? { settlementMode: draft.settlementMode ?? defaultSettlement(bill) }
      : {}),
    ...(pinShown ? { approvalPin: draft.pin } : {}),
  };
  const key = crypto.randomUUID();
  ui().patchDraft({ saving: true, idempotencyKey: key, pinMessage: null });
  try {
    const res = await send(bill.billNo, body, key);
    playSound('chime');
    qc.setQueryData(billKeys.detail(bill.billNo), res.bill);
    void qc.invalidateQueries({ queryKey: billKeys.lists });
    void qc.invalidateQueries({ queryKey: sessionKeys.summary });
    void qc.invalidateQueries({ queryKey: catalogKeys.all });
    ui().finishEdit();
    ui().toast(successToast(res.edit));
    void printEdit(qc, res);
  } catch (error) {
    // The PIN is cleared after every save attempt (05 §C.8.7).
    ui().patchDraft({ saving: false, pin: '' });
    onEditFailure(qc, connectivity, bill, error);
  }
}

function onEditFailure(
  qc: QueryClient,
  connectivity: EditDeps['connectivity'],
  bill: BillDetail,
  error: unknown,
): void {
  const ui = useUiStore.getState;
  const shake = () => {
    ui().patchDraft({ pinShake: (draftNow()?.pinShake ?? 0) + 1 });
  };
  if (!isApiError(error)) {
    ui().toast(GENERIC_MESSAGE);
    return;
  }
  switch (error.code) {
    case 'BILL_REVISION_CONFLICT': {
      playSound('bop');
      ui().finishEdit();
      const details = BillRevisionConflictDetails.safeParse(error.details);
      if (details.success) qc.setQueryData(billKeys.detail(bill.billNo), details.data.bill);
      else void qc.invalidateQueries({ queryKey: billKeys.detail(bill.billNo) });
      ui().toast('This bill changed on another counter. Showing the latest.');
      return;
    }
    case 'BILL_ALREADY_VOIDED':
      playSound('bop');
      ui().finishEdit();
      void qc.invalidateQueries({ queryKey: billKeys.detail(bill.billNo) });
      ui().toast('Voided · cannot edit');
      return;
    case 'NOT_FOUND':
      playSound('bop');
      ui().finishEdit();
      void qc.invalidateQueries({ queryKey: billKeys.lists });
      ui().toast('Bill not found');
      return;
    case 'APPROVAL_REQUIRED': {
      const details = ApprovalRequiredDetails.safeParse(error.details);
      ui().patchDraft({
        approval: details.success
          ? { reasonText: details.data.reasonText, approverNames: details.data.approverNames }
          : null,
        pinMessage: { text: PIN_NEEDED, tone: 'error' },
      });
      return;
    }
    case 'APPROVAL_PIN_INVALID':
    case 'LOCKED':
      playSound('bop');
      ui().patchDraft({ pinMessage: { text: error.message, tone: 'error' } });
      shake();
      return;
    case 'EDIT_NO_CHANGE':
    case 'EDIT_ADDS_ITEM':
    case 'SETTLEMENT_MODE_REQUIRED':
    case 'SETTLEMENT_MODE_NOT_ALLOWED':
      ui().toast(error.message);
      Sentry.captureMessage(`Bill edit ${error.code}`, {
        level: 'error',
        tags: { request_id: error.requestId ?? 'none' },
      });
      return;
    case 'SESSION_ENDED':
    case 'UNAUTHENTICATED':
    case 'DEVICE_NOT_PAIRED':
      // The auth router has signed the counter out; the unsaved edit is lost ([Confirmed] W3).
      return;
    default:
      ui().toast(GENERIC_MESSAGE);
      if (isNoAnswer(error)) connectivity.reportFailure();
  }
}
