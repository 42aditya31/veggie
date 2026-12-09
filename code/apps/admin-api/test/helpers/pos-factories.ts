import { randomBytes } from 'node:crypto';

import type { TestDb } from './test-db';

/**
 * POS rows the Admin reads (06 §E), written as the POS Backend role inside the test transaction
 * (`openTestDb({ withPos: true })`). Only what the Admin screens need; the POS Backend's own rules
 * (sale maths, payment checks) are its tests' business.
 */

let billSequence = 0;

/** A paired device seen just now, and a session of `cashierId` on it. */
export function signIn(tdb: TestDb, terminalId: number, cashierId: number, startedAt: Date) {
  return tdb.asPos(async () => {
    const device = await tdb.db
      .insertInto('sales.terminal_devices')
      .values({
        terminal_id: terminalId,
        token_hash: randomBytes(32),
        device_epoch_at_pairing: 0,
        user_agent: 'test',
        paired_at: startedAt,
        last_seen_at: startedAt,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return tdb.db
      .insertInto('sales.terminal_sessions')
      .values({
        terminal_id: terminalId,
        cashier_id: cashierId,
        device_id: device.id,
        token_hash: randomBytes(32),
        session_epoch_at_start: 0,
        credential_version_at_start: 1,
        started_at: startedAt,
        last_seen_at: startedAt,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
  });
}

export interface BillInput {
  terminalId: number;
  cashierId: number;
  sessionId: number;
  businessDate: string;
  createdAt: Date;
  /** One line per product, each paid in full at once. */
  lines: { productId: number; name: string; unit: string; pricePaise: number; qtyMilli: number }[];
  mode?: 'cash' | 'upi' | 'credit';
  customerName?: string;
  customerMobile?: string | null;
  customerId?: number;
  status?: 'completed' | 'voided';
  /** Pays the total in two parts: this much by UPI, the rest in `mode` (cash by default). */
  upiPartPaise?: number;
  /** No payment row (a voided bill whose money went back). */
  unpaid?: boolean;
}

/** A completed bill (rev 1) with its lines and one sale payment of its total. */
export function createBill(tdb: TestDb, input: BillInput) {
  return tdb.asPos(async () => {
    billSequence += 1;
    const amounts = input.lines.map((l) => Math.round((l.pricePaise * l.qtyMilli) / 1000));
    const total = amounts.reduce((sum, a) => sum + a, 0);
    const bill = await tdb.db
      .insertInto('sales.bills')
      .values({
        bill_no: `VP-C-2627-${String(900_000 + billSequence)}`,
        txn: `txn-test-${String(billSequence)}-${randomBytes(4).toString('hex')}`,
        terminal_id: input.terminalId,
        cashier_id: input.cashierId,
        session_id: input.sessionId,
        status: input.status ?? 'completed',
        customer_name_snapshot: input.customerName ?? 'Walk-in',
        customer_mobile: input.customerMobile ?? null,
        customer_id: input.customerId ?? null,
        subtotal_paise: total,
        round_off_paise: 0,
        total_paise: total,
        business_date: input.businessDate,
        created_at: input.createdAt,
      })
      .returning(['id', 'bill_no'])
      .executeTakeFirstOrThrow();
    await tdb.db
      .insertInto('sales.bill_lines')
      .values(
        input.lines.map((l, i) => ({
          bill_id: bill.id,
          line_no: i + 1,
          product_id: l.productId,
          product_name_snapshot: l.name,
          unit_snapshot: l.unit,
          unit_price_paise: l.pricePaise,
          qty_milli: l.qtyMilli,
          amount_paise: amounts[i] ?? 0,
          entry_mode: 'count',
          valid_from_rev: 1,
        })),
      )
      .execute();
    const upi = input.upiPartPaise ?? 0;
    const parts = [
      { mode: input.mode ?? 'cash', amount: total - upi },
      { mode: 'upi', amount: upi },
    ].filter((part) => part.amount > 0 && input.unpaid !== true);
    if (parts.length > 0) {
      await tdb.db
        .insertInto('sales.bill_payments')
        .values(
          parts.map((part) => ({
            bill_id: bill.id,
            rev: 1,
            direction: 'sale',
            mode: part.mode,
            amount_paise: part.amount,
            business_date: input.businessDate,
            created_at: input.createdAt,
          })),
        )
        .execute();
    }
    return { ...bill, totalPaise: total };
  });
}

/**
 * Takes `qtyMilli` of the bill's first line off (rev → rev + 1), refunds the difference in
 * `mode` and writes its credit note, as a reduce edit on `terminalId` by `cashierId`.
 */
export function reduceBill(
  tdb: TestDb,
  input: {
    billId: number;
    terminalId: number;
    cashierId: number;
    businessDate: string;
    at: Date;
    qtyMilli: number;
    mode: 'cash' | 'upi';
    cnNo: string;
  },
) {
  return tdb.asPos(async () => {
    const bill = await tdb.db
      .selectFrom('sales.bills')
      .select(['rev', 'total_paise'])
      .where('id', '=', input.billId)
      .executeTakeFirstOrThrow();
    const line = await tdb.db
      .selectFrom('sales.bill_lines')
      .selectAll()
      .where('bill_id', '=', input.billId)
      .where('valid_to_rev', 'is', null)
      .orderBy('line_no')
      .executeTakeFirstOrThrow();
    const toRev = bill.rev + 1;
    const newQty = line.qty_milli - input.qtyMilli;
    const newAmount = Math.round((line.unit_price_paise * newQty) / 1000);
    const delta = newAmount - line.amount_paise;
    const toTotal = bill.total_paise + delta;
    const edit = await tdb.db
      .insertInto('sales.bill_edits')
      .values({
        bill_id: input.billId,
        from_rev: bill.rev,
        to_rev: toRev,
        edited_by_cashier_id: input.cashierId,
        terminal_id: input.terminalId,
        reason: 'Wrong quantity',
        from_total_paise: bill.total_paise,
        to_total_paise: toTotal,
        delta_paise: delta,
        settlement_mode: input.mode,
        idempotency_key: randomBytes(8).toString('hex'),
        created_at: input.at,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await tdb.db
      .insertInto('sales.bill_edit_lines')
      .values({ edit_id: edit.id, product_id: line.product_id, change_milli: -input.qtyMilli })
      .execute();
    await tdb.db
      .updateTable('sales.bill_lines')
      .set({ valid_to_rev: toRev })
      .where('id', '=', line.id)
      .execute();
    await tdb.db
      .insertInto('sales.bill_lines')
      .values({
        bill_id: input.billId,
        line_no: line.line_no,
        product_id: line.product_id,
        product_name_snapshot: line.product_name_snapshot,
        product_name_hi_snapshot: line.product_name_hi_snapshot,
        unit_snapshot: line.unit_snapshot,
        unit_price_paise: line.unit_price_paise,
        qty_milli: newQty,
        amount_paise: newAmount,
        entry_mode: line.entry_mode,
        valid_from_rev: toRev,
      })
      .execute();
    await tdb.db
      .insertInto('sales.bill_payments')
      .values({
        bill_id: input.billId,
        rev: toRev,
        direction: 'refund',
        mode: input.mode,
        amount_paise: -delta,
        business_date: input.businessDate,
        created_at: input.at,
      })
      .execute();
    await tdb.db
      .insertInto('sales.credit_notes')
      .values({
        cn_no: input.cnNo,
        bill_id: input.billId,
        edit_id: edit.id,
        amount_paise: -delta,
        mode: input.mode,
        created_at: input.at,
      })
      .execute();
    await tdb.db
      .updateTable('sales.bills')
      .set({
        rev: toRev,
        status: 'edited',
        subtotal_paise: toTotal,
        total_paise: toTotal,
        edited_at: input.at,
      })
      .where('id', '=', input.billId)
      .execute();
    return { toTotalPaise: toTotal, refundPaise: -delta };
  });
}
