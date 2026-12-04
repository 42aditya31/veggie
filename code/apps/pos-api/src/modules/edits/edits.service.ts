import type { Database } from '@vp/database';
import { businessDate, fyCode, needsApproval } from '@vp/domain';
import {
  type BillDetail,
  type BillEditResponse,
  type CreateBillEditRequest,
  type EDIT_REASON_LABELS,
  type EDIT_REASONS,
  PaymentMode,
  Unit,
} from '@vp/pos-contracts';

import { loadBillDetail } from '@/modules/bills/bill-detail.repository';
import type { NumberSeriesRepository } from '@/modules/numbering/number-series.repository';
import { editText } from '@/modules/outbox/activity-text';
import type { OutboxRepository, PosEvent } from '@/modules/outbox/outbox.repository';
import type { PinGuard } from '@/modules/session/pin-guard';
import type { PinVerifier } from '@/modules/session/pin-verifier';
import { lockOwnSession } from '@/modules/session/session-lock';
import { approverNames } from '@/modules/session/session.service';
import type { StockRepository } from '@/modules/stock/stock.repository';
import type { Actor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import {
  approvalRequired,
  billAlreadyVoided,
  billNotFound,
  billRevisionConflict,
  settlementModeNotAllowed,
  settlementModeRequired,
} from '@/shared/errors';
import { uniqueViolation } from '@/shared/pg-error-map';
import { inTransaction } from '@/shared/transaction';

import { type Approver, approvalReasonText, resolveApprover } from './approval';
import { computeEdit, type EditPlan } from './edit-calc';

const REASON_LABEL: Record<(typeof EDIT_REASONS)[number], (typeof EDIT_REASON_LABELS)[number]> = {
  customer_changed_mind: 'Customer changed mind',
  wrong_quantity: 'Wrong quantity',
  wrong_item_billed: 'Wrong item billed',
  damaged_not_fresh: 'Damaged / not fresh',
};

/** Thrown inside the transaction: the bill changed since the plan was made. */
class Outdated extends Error {
  constructor(readonly kind: 'voided' | 'revision') {
    super('bill changed');
  }
}
/** The plan needs an approval it did not have when made (the limit changed, the approver left). */
class NeedsApprovalNow extends Error {
  constructor(
    readonly reason: NonNullable<Awaited<ReturnType<typeof needsApproval>>>,
    readonly billCashierId: number,
    readonly limitPaise: number,
  ) {
    super('approval now required');
  }
}

export interface EditsDeps {
  db: Database;
  outbox: OutboxRepository;
  series: NumberSeriesRepository;
  stock: StockRepository;
  clock: Clock;
  pinVerifier: PinVerifier;
  pinGuard: PinGuard;
}

/** Bill edit / refund / collect / void (06 §C.11). */
export function createEditsService(d: EditsDeps) {
  async function loadHeader(db: Database, billNo: string, lock: boolean) {
    let q = db
      .selectFrom('sales.bills as b')
      .select(['b.id', 'b.rev', 'b.status', 'b.cashier_id', 'b.total_paise'])
      .where('b.bill_no', '=', billNo);
    if (lock) q = q.forUpdate();
    return q.executeTakeFirst();
  }

  async function detailOf(billNo: string): Promise<BillDetail> {
    const bill = await loadBillDetail(d.db, { billNo });
    if (!bill) throw billNotFound();
    return bill;
  }

  /** The stored answer for an edit already saved with this key (06 §C.11 check 3). */
  async function replayOf(
    billId: number,
    billNo: string,
    key: string,
  ): Promise<BillEditResponse | null> {
    const edit = await d.db
      .selectFrom('sales.bill_edits as e')
      .leftJoin('sales.credit_notes as cn', 'cn.edit_id', 'e.id')
      .select([
        'e.to_rev',
        'e.delta_paise',
        'e.settlement_mode',
        'e.approver_name_snapshot',
        'e.approval_reason',
        'cn.cn_no',
      ])
      .where('e.bill_id', '=', billId)
      .where('e.idempotency_key', '=', key)
      .executeTakeFirst();
    if (!edit) return null;
    const bill = await detailOf(billNo);
    const voided = bill.status === 'voided' && bill.rev === edit.to_rev;
    const entry = bill.edits.find((e) => e.toRev === edit.to_rev);
    return {
      edit: {
        toRev: edit.to_rev,
        deltaPaise: edit.delta_paise,
        settlementMode:
          edit.settlement_mode === null ? null : PaymentMode.parse(edit.settlement_mode),
        creditNoteNo: edit.cn_no,
        status: voided ? 'voided' : 'edited',
        approvedByName: edit.approver_name_snapshot,
        approvalReason: entry?.approvalReason ?? null,
      },
      receiptMark: voided ? 'VOIDED' : 'REVISED',
      bill,
    };
  }

  async function conflictOrReplay(
    billId: number,
    billNo: string,
    key: string,
  ): Promise<BillEditResponse> {
    const replay = await replayOf(billId, billNo, key);
    if (replay) return replay;
    throw billRevisionConflict(await detailOf(billNo));
  }

  function approvalFor(actor: Actor, billCashierId: number, plan: EditPlan, limitPaise: number) {
    return needsApproval({
      actorRole: actor.role,
      actorCashierCode: String(actor.cashierId),
      billCashierCode: String(billCashierId),
      isVoid: plan.isVoid,
      refundPaise: plan.refundPaise,
      limitPaise,
    });
  }

  async function approvalError(e: NeedsApprovalNow) {
    const billCashier = await d.db
      .selectFrom('staff.cashiers')
      .select('short_name')
      .where('id', '=', e.billCashierId)
      .executeTakeFirstOrThrow();
    return approvalRequired({
      reason: e.reason,
      reasonText: approvalReasonText(e.reason, billCashier.short_name, e.limitPaise),
      approverNames: await approverNames(d.db),
    });
  }

  return {
    async edit(
      billNo: string,
      input: CreateBillEditRequest,
      actor: Actor,
      idempotencyKey: string,
    ): Promise<{ response: BillEditResponse; replayed: boolean }> {
      const now = d.clock.now();
      // Checks 1–3 (not found → voided → revision), outside the transaction.
      const header = await loadHeader(d.db, billNo, false);
      if (!header) throw billNotFound();
      if (header.status === 'voided') {
        const replay = await replayOf(header.id, billNo, idempotencyKey);
        if (replay) return { response: replay, replayed: true };
        throw billAlreadyVoided();
      }
      if (header.rev !== input.expectRev) {
        return {
          response: await conflictOrReplay(header.id, billNo, idempotencyKey),
          replayed: true,
        };
      }

      const lines = await d.db
        .selectFrom('sales.bill_lines')
        .select([
          'line_no',
          'product_id',
          'unit_snapshot',
          'unit_price_paise',
          'qty_milli',
          'amount_paise',
        ])
        .where('bill_id', '=', header.id)
        .where('valid_to_rev', 'is', null)
        .orderBy('line_no')
        .execute();
      const plan = computeEdit(
        lines.map((l) => ({
          lineNo: l.line_no,
          productId: l.product_id,
          unit: Unit.parse(l.unit_snapshot),
          unitPricePaise: l.unit_price_paise,
          qtyMilli: l.qty_milli,
          amountPaise: l.amount_paise,
        })),
        input.lines,
        header.total_paise,
      );

      // Settlement (06 §C.11): needed when money moves; credit only for bills that used it.
      let settlementMode: 'cash' | 'upi' | null = null;
      if (plan.deltaPaise !== 0) {
        if (input.settlementMode === undefined) throw settlementModeRequired();
        // No v1 bill has a credit payment (OD-07), and POS cannot post udhaar (Z-15).
        if (input.settlementMode === 'credit') throw settlementModeNotAllowed();
        settlementMode = input.settlementMode;
      }

      // Approval (02 §7.2), authoritative on the server.
      const settings = await d.db
        .selectFrom('platform.store_settings')
        .select('edit_limit_paise')
        .executeTakeFirstOrThrow();
      const reason = approvalFor(actor, header.cashier_id, plan, settings.edit_limit_paise);
      let approver: Approver | null = null;
      if (reason !== null) {
        if (input.approvalPin === undefined) {
          throw await approvalError(
            new NeedsApprovalNow(reason, header.cashier_id, settings.edit_limit_paise),
          );
        }
        approver = await resolveApprover(d, actor, input.approvalPin, now);
      }

      const day = businessDate(now);
      try {
        await inTransaction(d.db, async (trx) => {
          await lockOwnSession(trx, actor.sessionId);
          const creditNoteNo =
            plan.deltaPaise < 0 ? await d.series.allocate(trx, 'VP-R', fyCode(day)) : null;
          const bill = await loadHeader(trx, billNo, true);
          if (!bill) throw billNotFound();
          if (bill.status === 'voided') throw new Outdated('voided');
          if (bill.rev !== input.expectRev) throw new Outdated('revision');

          const limit = await trx
            .selectFrom('platform.store_settings')
            .select('edit_limit_paise')
            .executeTakeFirstOrThrow();
          const reasonNow = approvalFor(actor, bill.cashier_id, plan, limit.edit_limit_paise);
          if (reasonNow !== null && approver === null) {
            throw new NeedsApprovalNow(reasonNow, bill.cashier_id, limit.edit_limit_paise);
          }
          if (reasonNow !== null && approver !== null && approver.cashierId !== null) {
            const still = await trx
              .selectFrom('staff.cashiers')
              .select('active')
              .where('id', '=', approver.cashierId)
              .executeTakeFirst();
            if (still?.active !== true) {
              throw new NeedsApprovalNow(reasonNow, bill.cashier_id, limit.edit_limit_paise);
            }
          }
          const recorded = reasonNow === null ? null : approver;
          const newRev = bill.rev + 1;

          // 5. Line versions: close changed ones, write the new ones (removed lines get none).
          const changedNos = plan.changed.map((c) => c.lineNo);
          const closed = await trx
            .updateTable('sales.bill_lines')
            .set({ valid_to_rev: newRev })
            .where('bill_id', '=', bill.id)
            .where('valid_to_rev', 'is', null)
            .where('line_no', 'in', changedNos)
            .returningAll()
            .execute();
          const kept = plan.changed.filter((c) => c.newQtyMilli > 0);
          if (kept.length > 0) {
            await trx
              .insertInto('sales.bill_lines')
              .values(
                kept.map((c) => {
                  const old = closed.find((l) => l.line_no === c.lineNo);
                  if (!old) throw new Error(`line ${String(c.lineNo)} not found`);
                  return {
                    bill_id: bill.id,
                    line_no: c.lineNo,
                    product_id: old.product_id,
                    product_name_snapshot: old.product_name_snapshot,
                    product_name_hi_snapshot: old.product_name_hi_snapshot,
                    unit_snapshot: old.unit_snapshot,
                    unit_price_paise: old.unit_price_paise,
                    qty_milli: c.newQtyMilli,
                    amount_paise: c.newAmountPaise,
                    entry_mode: old.entry_mode,
                    valid_from_rev: newRev,
                  };
                }),
              )
              .execute();
          }

          // 6. The edit and its per-product changes.
          const edit = await trx
            .insertInto('sales.bill_edits')
            .values({
              bill_id: bill.id,
              from_rev: bill.rev,
              to_rev: newRev,
              edited_by_cashier_id: actor.cashierId,
              terminal_id: actor.terminalId,
              approval_reason: reasonNow,
              approved_by_cashier_id: recorded?.cashierId ?? null,
              approved_by_owner: recorded?.byOwner ?? false,
              approver_name_snapshot: recorded?.nameSnapshot ?? null,
              reason: REASON_LABEL[input.reason],
              from_total_paise: bill.total_paise,
              to_total_paise: plan.totalPaise,
              delta_paise: plan.deltaPaise,
              settlement_mode: settlementMode,
              idempotency_key: idempotencyKey,
              created_at: now,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          if (plan.productChanges.length > 0) {
            await trx
              .insertInto('sales.bill_edit_lines')
              .values(
                plan.productChanges.map((p) => ({
                  edit_id: edit.id,
                  product_id: p.productId,
                  change_milli: p.changeMilli,
                })),
              )
              .execute();
          }

          // 7. Money, on the edit's business date; a credit note whenever the total fell.
          if (settlementMode !== null && plan.deltaPaise !== 0) {
            await trx
              .insertInto('sales.bill_payments')
              .values({
                bill_id: bill.id,
                rev: newRev,
                direction: plan.deltaPaise < 0 ? 'refund' : 'collect',
                mode: settlementMode,
                amount_paise: Math.abs(plan.deltaPaise),
                business_date: day,
                created_at: now,
              })
              .execute();
          }
          if (creditNoteNo !== null && settlementMode !== null) {
            await trx
              .insertInto('sales.credit_notes')
              .values({
                cn_no: creditNoteNo,
                bill_id: bill.id,
                edit_id: edit.id,
                amount_paise: -plan.deltaPaise,
                mode: settlementMode,
                created_at: now,
              })
              .execute();
          }

          // 8. Stock: returns go back, increases are taken; the product's current tracking (PB-OQ-9).
          const tracked = new Set(
            plan.productChanges.length === 0
              ? []
              : (
                  await trx
                    .selectFrom('catalog.products')
                    .select('id')
                    .where(
                      'id',
                      'in',
                      plan.productChanges.map((p) => p.productId),
                    )
                    .where('track_stock', '=', true)
                    .execute()
                ).map((p) => p.id),
          );
          const stock = await d.stock.applyStockDeltas(
            trx,
            plan.productChanges
              .filter((p) => tracked.has(p.productId))
              .map((p) => ({ productId: p.productId, deltaMilli: -p.changeMilli })),
            { type: 'bill_edit', billNo, cashierId: actor.cashierId, now },
          );

          // 9. The bill's new revision.
          await trx
            .updateTable('sales.bills')
            .set({
              rev: newRev,
              status: plan.status,
              subtotal_paise: plan.subtotalPaise,
              round_off_paise: plan.roundOffPaise,
              total_paise: plan.totalPaise,
              edited_at: now,
              updated_at: now,
            })
            .where('id', '=', bill.id)
            .execute();

          // 11. Events.
          const events: PosEvent[] = [
            {
              type: 'bill.edited',
              entityType: 'bill',
              entityId: billNo,
              cashierId: actor.cashierId,
              terminalId: actor.terminalId,
              payload: {
                billNo,
                rev: newRev,
                status: plan.status,
                deltaPaise: plan.deltaPaise,
                creditNoteNo,
                settlementMode,
                terminalCode: actor.terminalCode,
                cashierCode: actor.cashierCode,
                businessDate: day,
              },
              activity: { type: 'edit', text: editText(billNo, plan.isVoid, plan.deltaPaise) },
              createdAt: now,
            },
          ];
          if (stock.length > 0) {
            events.push({
              type: 'stock.changed',
              entityType: 'bill',
              entityId: billNo,
              cashierId: actor.cashierId,
              terminalId: actor.terminalId,
              payload: {
                reason: 'bill_edit',
                ref: billNo,
                productIds: stock.map((s) => s.productId),
                mismatchRaised: stock.filter((s) => s.mismatchRaised).map((s) => s.productId),
              },
              createdAt: now,
            });
          }
          await d.outbox.insertEvents(trx, events);
        });
      } catch (error) {
        if (error instanceof Outdated) {
          if (error.kind === 'voided') {
            const replay = await replayOf(header.id, billNo, idempotencyKey);
            if (replay) return { response: replay, replayed: true };
            throw billAlreadyVoided();
          }
          return {
            response: await conflictOrReplay(header.id, billNo, idempotencyKey),
            replayed: true,
          };
        }
        if (error instanceof NeedsApprovalNow) throw await approvalError(error);
        if (uniqueViolation(error) === 'bill_edits_bill_idempotency_key') {
          const replay = await replayOf(header.id, billNo, idempotencyKey);
          if (replay) return { response: replay, replayed: true };
        }
        throw error;
      }

      const replayed = await replayOf(header.id, billNo, idempotencyKey);
      if (!replayed) throw new Error('saved edit not found');
      return { response: replayed, replayed: false };
    },
  };
}

export type EditsService = ReturnType<typeof createEditsService>;
