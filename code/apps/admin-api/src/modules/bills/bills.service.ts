import {
  type BillDetailResponse,
  type BillRow,
  type BillsQuery,
  type BillsResponse,
  BillStatus,
  type EditLog,
  ProductUnit,
  type ReprintResponse,
  SettlementMode,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { z } from 'zod';

import type { AdminActor } from '@/shared/actor';
import { fieldInvalid, notFound } from '@/shared/errors';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import { inTransaction } from '@/shared/transaction';

import type { BillFilter, BillsRepository } from './bills.repository';

type PageRecord = Awaited<ReturnType<BillsRepository['page']>>[number];
type EditRecord = Awaited<ReturnType<BillsRepository['edits']>>[number];
type EditLineRecord = Awaited<ReturnType<BillsRepository['editLines']>>[number];

/** The list cursor: the last row's time and id (opaque to the website). */
const Cursor = z.object({ t: z.iso.datetime(), i: z.number().int().positive() });
const encodeCursor = (createdAt: Date, id: number): string =>
  Buffer.from(JSON.stringify({ t: createdAt.toISOString(), i: id })).toString('base64url');
function decodeCursor(cursor: string): { createdAt: Date; id: number } {
  try {
    const { t, i } = Cursor.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
    return { createdAt: new Date(t), id: i };
  } catch {
    throw fieldInvalid('cursor', 'Refresh and try again.');
  }
}

/** A view column that is never null for a real row (06 §E.3 views make every column nullable). */
function present<T>(value: T | null, column: string): T {
  if (value === null) throw new Error(`sales.bill_current_lines.${column} is null`);
  return value;
}

/**
 * [Decision] (04 #31 "≥ 3 digits also matches customer_mobile"): a search of only digits (spaces
 * allowed), at least 3 of them, also looks in the mobile number.
 */
export function toFilter(
  query: Omit<BillsQuery, 'limit' | 'cursor' | 'sort' | 'include'>,
): BillFilter {
  const q = query.q === undefined || query.q === '' ? undefined : query.q.toLowerCase();
  const digits = q?.replace(/\s/g, '');
  return {
    ...(q !== undefined && { q }),
    ...(digits !== undefined && /^\d{3,}$/.test(digits) && { mobileDigits: digits }),
    ...(query.status !== undefined && { statuses: query.status }),
    ...(query.terminal !== undefined && { terminalCode: query.terminal }),
    ...(query.cashier !== undefined && { cashierCode: query.cashier }),
    ...(query.from !== undefined && { from: query.from }),
    ...(query.to !== undefined && { to: query.to }),
  };
}

function toBillRow(r: Omit<PageRecord, 'id'>): BillRow {
  return {
    billNo: r.bill_no,
    createdAt: r.created_at.toISOString(),
    businessDate: r.business_date,
    status: BillStatus.parse(r.status),
    rev: r.rev,
    terminal: { code: r.terminal_code, name: r.terminal_name },
    cashier: { code: r.cashier_code, shortName: r.cashier_short_name },
    customerName: r.customer_name_snapshot,
    customerMobile: r.customer_mobile,
    itemCount: r.item_count,
    payments: {
      cashNetPaise: r.cash_net_paise,
      upiNetPaise: r.upi_net_paise,
      creditNetPaise: r.credit_net_paise,
    },
    totalPaise: r.total_paise,
  };
}

/** Edit rows and their lines → each bill's `EditLog[]`, oldest first. */
export function toEditLogs(
  edits: readonly EditRecord[],
  lines: readonly EditLineRecord[],
): Map<number, EditLog[]> {
  const byEdit = new Map<number, EditLineRecord[]>();
  for (const line of lines) byEdit.set(line.edit_id, [...(byEdit.get(line.edit_id) ?? []), line]);
  const change = (l: EditLineRecord) => ({
    productName: l.product_name,
    unit: ProductUnit.parse(l.unit),
    qtyMilli: Math.abs(l.change_milli),
  });
  const logs = new Map<number, EditLog[]>();
  for (const e of edits) {
    const own = byEdit.get(e.id) ?? [];
    logs.set(e.bill_id, [
      ...(logs.get(e.bill_id) ?? []),
      {
        toRev: e.to_rev,
        at: e.created_at.toISOString(),
        editor: { code: e.editor_code, shortName: e.editor_short_name },
        terminalCode: e.terminal_code,
        removed: own.filter((l) => l.change_milli < 0).map(change),
        added: own.filter((l) => l.change_milli > 0).map(change),
        fromTotalPaise: e.from_total_paise,
        toTotalPaise: e.to_total_paise,
        deltaPaise: e.delta_paise,
        settlementMode: e.settlement_mode === null ? null : SettlementMode.parse(e.settlement_mode),
        creditNoteNo: e.cn_no,
        approverName: e.approver_name_snapshot,
        reason: e.reason,
      },
    ]);
  }
  return logs;
}

/** Invoices and the Billing history (04 §C.7): the POS's bills, read only. */
export function createBillsService(d: {
  db: Database;
  repo: BillsRepository;
  audit: AuditRepository;
}) {
  async function editLogsOf(billIds: readonly number[]): Promise<Map<number, EditLog[]>> {
    const edits = await d.repo.edits(d.db, billIds);
    const lines = await d.repo.editLines(
      d.db,
      edits.map((e) => e.id),
    );
    return toEditLogs(edits, lines);
  }

  return {
    /** #31: a page newest first, the next cursor, and the strip over the whole filter. */
    async list(query: BillsQuery): Promise<BillsResponse> {
      const filter = toFilter(query);
      const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
      const rows = await d.repo.page(d.db, filter, { limit: query.limit + 1, after });
      const pageRows = rows.slice(0, query.limit);
      const last = pageRows.at(-1);
      const edits =
        query.include === 'edits' ? await editLogsOf(pageRows.map((r) => r.id)) : undefined;
      const s = await d.repo.summary(d.db, filter);
      return {
        items: pageRows.map((r) => ({
          ...toBillRow(r),
          ...(edits !== undefined && { edits: edits.get(r.id) ?? [] }),
        })),
        nextCursor:
          rows.length > query.limit && last !== undefined
            ? encodeCursor(last.created_at, last.id)
            : null,
        summary: {
          bills: s.bills,
          salesPaise: s.sales_paise,
          cashNetPaise: s.cash,
          upiNetPaise: s.upi,
          udhaarPaise: s.credit,
          editCount: s.edit_count,
          refundedPaise: s.refunded,
        },
      };
    },

    /** #32: the bill, its current lines, every payment, edit and credit note, and reprints. */
    async detail(billNo: string): Promise<BillDetailResponse> {
      const b = await d.repo.findBill(d.db, billNo);
      if (!b) throw notFound();
      const edits = (await editLogsOf([b.id])).get(b.id) ?? [];
      const lines = await d.repo.currentLines(d.db, b.id);
      const payments = await d.repo.payments(d.db, b.id);
      const creditNotes = await d.repo.creditNotes(d.db, b.id);
      return {
        bill: { ...toBillRow(b), edits },
        lines: lines.map((l) => ({
          lineNo: present(l.line_no, 'line_no'),
          productId: present(l.product_id, 'product_id'),
          productName: present(l.product_name_snapshot, 'product_name_snapshot'),
          productNameHi: l.product_name_hi_snapshot,
          unit: ProductUnit.parse(l.unit_snapshot),
          unitPricePaise: present(l.unit_price_paise, 'unit_price_paise'),
          qtyMilli: present(l.qty_milli, 'qty_milli'),
          amountPaise: present(l.amount_paise, 'amount_paise'),
        })),
        subtotalPaise: b.subtotal_paise,
        roundOffPaise: b.round_off_paise,
        totalPaise: b.total_paise,
        firstTotalPaise: edits[0]?.fromTotalPaise ?? null,
        latestCreditNoteNo: creditNotes.at(-1)?.cn_no ?? null,
        payments: payments.map((p) => ({
          rev: p.rev,
          direction: z.enum(['sale', 'refund', 'collect']).parse(p.direction),
          mode: SettlementMode.parse(p.mode),
          amountPaise: p.amount_paise,
          businessDate: p.business_date,
          createdAt: p.created_at.toISOString(),
        })),
        creditNotes: creditNotes.map((cn) => ({
          cnNo: cn.cn_no,
          amountPaise: cn.amount_paise,
          mode: SettlementMode.parse(cn.mode),
          createdAt: cn.created_at.toISOString(),
        })),
        cashier: { code: b.cashier_code, shortName: b.cashier_short_name, name: b.cashier_name },
        terminal: { code: b.terminal_code, name: b.terminal_name },
        reprintCount: await d.repo.reprintCount(d.db, billNo),
      };
    },

    /**
     * #33 "Reprint": recorded in the audit log so "DUPLICATE" survives a reload. Nothing else
     * changes: no event, nothing on the POS.
     */
    reprint(actor: AdminActor, billNo: string): Promise<ReprintResponse> {
      return inTransaction(d.db, async (trx): Promise<ReprintResponse> => {
        if (!(await d.repo.billExists(trx, billNo))) throw notFound();
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'bill.reprint',
          entityType: 'bill',
          entityId: billNo,
          requestId: actor.requestId,
        });
        return { billNo, reprintCount: await d.repo.reprintCount(trx, billNo) };
      });
    },
  };
}

export type BillsService = ReturnType<typeof createBillsService>;
