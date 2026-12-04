import type { Database } from '@vp/database';
import {
  type BillDetail,
  BillStatus,
  EDIT_REASON_LABELS,
  EntryMode,
  PaymentMode,
  Unit,
} from '@vp/pos-contracts';
import { ApprovalReason } from '@vp/pos-contracts';
import { z } from 'zod';

const Direction = z.enum(['sale', 'refund', 'collect']);
const ReasonLabel = z.enum(EDIT_REASON_LABELS);

/** Which bill: by number (history, edits) or by the sale's `txn` (replay, #19). */
export type BillKey = { billNo: string } | { txn: string } | { id: number };

/**
 * A bill as every screen shows it (06 §D.2 `BillDetail`): header, current lines, payments (net
 * per mode and raw movements) and edits newest first. Four indexed queries, no transaction: a
 * statement snapshot is enough for a display, and `rev` is what the next edit sends back.
 */
export async function loadBillDetail(db: Database, key: BillKey): Promise<BillDetail | null> {
  let query = db
    .selectFrom('sales.bills as b')
    .innerJoin('staff.terminals as t', 't.id', 'b.terminal_id')
    .innerJoin('staff.cashiers as c', 'c.id', 'b.cashier_id')
    .select([
      'b.id',
      'b.bill_no',
      'b.status',
      'b.rev',
      'b.business_date',
      'b.created_at',
      'b.edited_at',
      'b.customer_name_snapshot',
      'b.customer_mobile',
      'b.subtotal_paise',
      'b.round_off_paise',
      'b.total_paise',
      't.code as terminalCode',
      't.name as terminalName',
      'c.code as cashierCode',
      'c.name as cashierName',
      'c.short_name as cashierShort',
    ]);
  query =
    'billNo' in key
      ? query.where('b.bill_no', '=', key.billNo)
      : 'txn' in key
        ? query.where('b.txn', '=', key.txn)
        : query.where('b.id', '=', key.id);
  const bill = await query.executeTakeFirst();
  if (!bill) return null;

  const allLines = await db
    .selectFrom('sales.bill_lines')
    .select([
      'line_no',
      'product_id',
      'product_name_snapshot',
      'product_name_hi_snapshot',
      'unit_snapshot',
      'unit_price_paise',
      'qty_milli',
      'amount_paise',
      'entry_mode',
      'valid_to_rev',
    ])
    .where('bill_id', '=', bill.id)
    .orderBy('line_no')
    .orderBy('valid_from_rev')
    .execute();
  const lines = allLines
    .filter((l) => l.valid_to_rev === null)
    .map((l) => ({
      lineNo: l.line_no,
      productId: l.product_id,
      name: l.product_name_snapshot,
      nameHi: l.product_name_hi_snapshot,
      unit: Unit.parse(l.unit_snapshot),
      unitPricePaise: l.unit_price_paise,
      qtyMilli: l.qty_milli,
      amountPaise: l.amount_paise,
      entryMode: EntryMode.parse(l.entry_mode),
    }));
  // Product names for edit changes come from the bill's own snapshots, any revision.
  const productOf = new Map(
    allLines.map((l) => [
      l.product_id,
      { name: l.product_name_snapshot, unit: Unit.parse(l.unit_snapshot) },
    ]),
  );

  const payments = await db
    .selectFrom('sales.bill_payments')
    .select([
      'rev',
      'direction',
      'mode',
      'amount_paise',
      'tendered_paise',
      'change_paise',
      'business_date',
      'created_at',
    ])
    .where('bill_id', '=', bill.id)
    .orderBy('id')
    .execute();
  const net = new Map<PaymentMode, number>();
  let cashTenderedPaise: number | null = null;
  let changePaise: number | null = null;
  let hasCredit = false;
  const movements = payments.map((p) => {
    const direction = Direction.parse(p.direction);
    const mode = PaymentMode.parse(p.mode);
    const signed = direction === 'refund' ? -p.amount_paise : p.amount_paise;
    net.set(mode, (net.get(mode) ?? 0) + signed);
    if (direction === 'sale') {
      if (mode === 'credit') hasCredit = true;
      if (mode === 'cash' && p.tendered_paise !== null) {
        cashTenderedPaise = p.tendered_paise;
        changePaise = p.change_paise;
      }
    }
    return {
      rev: p.rev,
      direction,
      mode,
      amountPaise: p.amount_paise,
      businessDate: p.business_date,
      createdAt: p.created_at.toISOString(),
    };
  });

  const edits = await db
    .selectFrom('sales.bill_edits as e')
    .innerJoin('staff.cashiers as c', 'c.id', 'e.edited_by_cashier_id')
    .innerJoin('staff.terminals as t', 't.id', 'e.terminal_id')
    .leftJoin('sales.credit_notes as cn', 'cn.edit_id', 'e.id')
    .select([
      'e.id',
      'e.to_rev',
      'e.created_at',
      'e.reason',
      'e.from_total_paise',
      'e.to_total_paise',
      'e.delta_paise',
      'e.settlement_mode',
      'e.approval_reason',
      'e.approver_name_snapshot',
      'c.code as cashierCode',
      'c.name as cashierName',
      'c.short_name as cashierShort',
      't.code as terminalCode',
      't.name as terminalName',
      'cn.cn_no',
    ])
    .where('e.bill_id', '=', bill.id)
    .orderBy('e.to_rev', 'desc')
    .execute();
  const editLines =
    edits.length === 0
      ? []
      : await db
          .selectFrom('sales.bill_edit_lines')
          .select(['edit_id', 'product_id', 'change_milli'])
          .where(
            'edit_id',
            'in',
            edits.map((e) => e.id),
          )
          .orderBy('product_id')
          .execute();

  const firstEdit = edits[edits.length - 1];
  return {
    billNo: bill.bill_no,
    status: BillStatus.parse(bill.status),
    rev: bill.rev,
    businessDate: bill.business_date,
    createdAt: bill.created_at.toISOString(),
    editedAt: bill.edited_at?.toISOString() ?? null,
    terminal: { code: bill.terminalCode, name: bill.terminalName },
    cashier: { code: bill.cashierCode, name: bill.cashierName, shortName: bill.cashierShort },
    customer: { name: bill.customer_name_snapshot, mobile: bill.customer_mobile },
    lines,
    itemCount: lines.length,
    subtotalPaise: bill.subtotal_paise,
    roundOffPaise: bill.round_off_paise,
    totalPaise: bill.total_paise,
    originalTotalPaise: firstEdit ? firstEdit.from_total_paise : null,
    payments: {
      net: [...net].map(([mode, amountPaise]) => ({ mode, amountPaise })),
      movements,
      cashTenderedPaise,
      changePaise,
    },
    hasCredit,
    edits: edits.map((e) => ({
      toRev: e.to_rev,
      createdAt: e.created_at.toISOString(),
      editedBy: { code: e.cashierCode, name: e.cashierName, shortName: e.cashierShort },
      terminal: { code: e.terminalCode, name: e.terminalName },
      reason: ReasonLabel.parse(e.reason),
      fromTotalPaise: e.from_total_paise,
      toTotalPaise: e.to_total_paise,
      deltaPaise: e.delta_paise,
      changes: editLines
        .filter((l) => l.edit_id === e.id)
        .map((l) => ({
          productId: l.product_id,
          name: productOf.get(l.product_id)?.name ?? '',
          unit: productOf.get(l.product_id)?.unit ?? 'piece',
          changeMilli: l.change_milli,
        })),
      settlementMode: e.settlement_mode === null ? null : PaymentMode.parse(e.settlement_mode),
      creditNoteNo: e.cn_no,
      approvalReason: e.approval_reason === null ? null : ApprovalReason.parse(e.approval_reason),
      approvedByName: e.approver_name_snapshot,
    })),
  };
}
