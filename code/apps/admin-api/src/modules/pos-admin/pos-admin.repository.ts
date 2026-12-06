import type { Database } from '@vp/database';
import { type NotNull, sql } from 'kysely';

/** India's business date of a stored instant (02 F9, OD-10): the same rule as the POS views. */
const istDate = (column: string) =>
  sql<string>`(${sql.ref(column)} at time zone 'Asia/Kolkata')::date`;

/** `staff.cashiers` and `staff.terminals`: the control fields Admin writes (04 §C.13, §D.1). */
export function createPosAdminRepository() {
  return {
    /** The POS login linked to each employee (`cashiers_employee_id_key`: at most one). */
    findCashiersOfEmployees: (db: Database, employeeIds: readonly number[]) =>
      employeeIds.length === 0
        ? Promise.resolve([])
        : db
            .selectFrom('staff.cashiers')
            .select(['employee_id', 'code', 'role', 'active'])
            .where('employee_id', 'in', employeeIds)
            .$narrowType<{ employee_id: NotNull }>()
            .execute(),

    /** True when an active cashier already has this name, in any case (E15). */
    async activeCashierNamed(db: Database, name: string): Promise<boolean> {
      const row = await db
        .selectFrom('staff.cashiers')
        .select('id')
        .where('active', '=', true)
        .where(sql<string>`lower(name)`, '=', name.toLowerCase())
        .executeTakeFirst();
      return row !== undefined;
    },

    insertCashier: (
      db: Database,
      cashier: {
        code: string;
        name: string;
        shortName: string;
        role: 'cashier' | 'manager';
        pinHash: string;
        employeeId: number | null;
        mobile: string | null;
        createdByUserId: number;
      },
    ) =>
      db
        .insertInto('staff.cashiers')
        .values({
          code: cashier.code,
          name: cashier.name,
          short_name: cashier.shortName,
          role: cashier.role,
          pin_hash: cashier.pinHash,
          active: true,
          employee_id: cashier.employeeId,
          mobile: cashier.mobile,
          created_by_user_id: cashier.createdByUserId,
        })
        .returning(['id', 'code'])
        .executeTakeFirstOrThrow(),

    lockCashierOfEmployee: (db: Database, employeeId: number) =>
      db
        .selectFrom('staff.cashiers')
        .select(['id', 'code', 'active'])
        .where('employee_id', '=', employeeId)
        .forUpdate()
        .executeTakeFirst(),

    /** #79: on again, with a new PIN hash; the version rises as for a PIN reset (02 §6.2). */
    async enableCashier(db: Database, cashierId: number, pinHash: string): Promise<void> {
      await db
        .updateTable('staff.cashiers')
        .set({ active: true, pin_hash: pinHash, credential_version: sql`credential_version + 1` })
        .where('id', '=', cashierId)
        .execute();
    },

    /** True when the employee linked to a login is active (E14). */
    async employeeActive(db: Database, employeeId: number): Promise<boolean> {
      const row = await db
        .selectFrom('staff.employees')
        .select('status')
        .where('id', '=', employeeId)
        .executeTakeFirst();
      return row?.status === 'active';
    },

    async disableCashier(db: Database, cashierId: number): Promise<void> {
      await db
        .updateTable('staff.cashiers')
        .set({ active: false })
        .where('id', '=', cashierId)
        .execute();
    },

    lockCashierByCode: (db: Database, code: string) =>
      db
        .selectFrom('staff.cashiers')
        .select(['id', 'code'])
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst(),

    /** A new PIN hash; the version rises so the POS can tell the login changed (02 §6.2). */
    async setCashierPin(db: Database, cashierId: number, pinHash: string): Promise<void> {
      await db
        .updateTable('staff.cashiers')
        .set({ pin_hash: pinHash, credential_version: sql`credential_version + 1` })
        .where('id', '=', cashierId)
        .execute();
    },

    /** A counter and the code of the cashier assigned to it, locked for a change. */
    async lockTerminal(db: Database, code: string) {
      const terminal = await db
        .selectFrom('staff.terminals')
        .select(['id', 'code', 'locked', 'assigned_cashier_id'])
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst();
      if (!terminal) return undefined;
      const cashier =
        terminal.assigned_cashier_id === null
          ? undefined
          : await db
              .selectFrom('staff.cashiers')
              .select('code')
              .where('id', '=', terminal.assigned_cashier_id)
              .executeTakeFirst();
      return { ...terminal, assignedCashierCode: cashier?.code ?? null };
    },

    /** One live code per counter: the earlier ones end now. */
    async expirePairingCodes(db: Database, terminalId: number, now: Date): Promise<void> {
      await db
        .updateTable('staff.terminal_pairing_codes')
        .set({ expires_at: now })
        .where('terminal_id', '=', terminalId)
        .where('consumed_at', 'is', null)
        .where('expires_at', '>', now)
        .execute();
    },

    async insertPairingCode(
      db: Database,
      code: { terminalId: number; codeHash: Buffer; expiresAt: Date; createdByUserId: number },
    ): Promise<void> {
      await db
        .insertInto('staff.terminal_pairing_codes')
        .values({
          terminal_id: code.terminalId,
          code_hash: code.codeHash,
          expires_at: code.expiresAt,
          created_by_user_id: code.createdByUserId,
        })
        .execute();
    },

    /**
     * Counter cards (#68): the control fields, the POS's live status (06 §E.3) and today's bills.
     * Bills "today" use the Admin clock's business date; the view's other columns are live.
     */
    terminalRows: (db: Database, q: { today: string; now: Date; code?: string }) => {
      let query = db
        .selectFrom('staff.terminals as t')
        .leftJoin('sales.terminal_live_status as v', 'v.terminal_id', 't.id')
        .leftJoin('staff.cashiers as ac', 'ac.id', 't.assigned_cashier_id')
        .leftJoin('staff.cashiers as sc', 'sc.id', 'v.cashier_id')
        .select([
          't.id',
          't.code',
          't.name',
          't.location',
          't.device_label',
          't.printer_width_mm',
          't.locked',
          't.updated_at',
          'v.is_online',
          'v.device_last_seen_at',
          'v.session_started_at',
          'v.last_bill_at',
          'ac.code as assigned_code',
          'ac.short_name as assigned_short_name',
          'ac.name as assigned_name',
          'sc.code as signed_in_code',
          'sc.short_name as signed_in_short_name',
          'sc.name as signed_in_name',
          sql<number>`(select count(*) from sales.bills b
            where b.terminal_id = t.id and b.business_date = ${q.today} and b.status <> 'voided')::int`.as(
            'bills_today',
          ),
          sql<number>`(select coalesce(sum(b.total_paise), 0) from sales.bills b
            where b.terminal_id = t.id and b.business_date = ${q.today} and b.status <> 'voided')::bigint`.as(
            'sales_today_paise',
          ),
          sql<boolean>`exists (select 1 from staff.terminal_pairing_codes p
            where p.terminal_id = t.id and p.consumed_at is null and p.expires_at > ${q.now})`.as(
            'has_active_pairing_code',
          ),
        ])
        .orderBy('t.code');
      if (q.code !== undefined) query = query.where('t.code', '=', q.code);
      return query.execute();
    },

    /** "Bill edits today" (#68): edits made on the business date, on any bill. */
    async billEditsOn(db: Database, date: string): Promise<number> {
      const row = await db
        .selectFrom('sales.bill_edits')
        .select(sql<number>`count(*)::int`.as('n'))
        .where(istDate('created_at'), '=', date)
        .executeTakeFirstOrThrow();
      return row.n;
    },

    /** "₹X refunded to customers" (#68): refunds paid out on the business date (06 §E.3). */
    async refundedOn(db: Database, date: string): Promise<number> {
      const row = await db
        .selectFrom('sales.daily_mode_totals')
        .select(sql<number>`coalesce(sum(refund_paise), 0)::bigint`.as('paise'))
        .where('business_date', '=', date)
        .executeTakeFirstOrThrow();
      return row.paise;
    },

    /**
     * Cashier rows (#77): the cashier, their employee, the counter of their open session, the
     * counter assigned to them, and today's figures on the bills they made (AB-OQ-18).
     */
    cashierRows: (db: Database, q: { today: string; code?: string }) => {
      let query = db
        .selectFrom('staff.cashiers as c')
        .leftJoin('staff.employees as e', 'e.id', 'c.employee_id')
        .leftJoin('staff.terminals as asg', 'asg.assigned_cashier_id', 'c.id')
        .leftJoinLateral(
          (eb) =>
            eb
              .selectFrom('sales.terminal_live_status as v')
              .innerJoin('staff.terminals as st', 'st.id', 'v.terminal_id')
              .select(['st.code', 'st.name'])
              .whereRef('v.cashier_id', '=', 'c.id')
              .orderBy('v.session_started_at', 'desc')
              .limit(1)
              .as('now'),
          (join) => join.onTrue(),
        )
        .select([
          'c.code',
          'c.name',
          'c.short_name',
          'c.role',
          'c.active',
          'e.code as employee_code',
          'now.code as now_terminal_code',
          'now.name as now_terminal_name',
          'asg.code as assigned_terminal_code',
          'asg.name as assigned_terminal_name',
          sql<number>`(select count(*) from sales.bills b
            where b.cashier_id = c.id and b.business_date = ${q.today} and b.status <> 'voided')::int`.as(
            'bills_today',
          ),
          sql<number>`(select coalesce(sum(b.total_paise), 0) from sales.bills b
            where b.cashier_id = c.id and b.business_date = ${q.today} and b.status <> 'voided')::bigint`.as(
            'sales_today_paise',
          ),
          sql<number>`(select count(*) from sales.bill_edits x join sales.bills b on b.id = x.bill_id
            where b.cashier_id = c.id
              and (x.created_at at time zone 'Asia/Kolkata')::date = ${q.today})::int`.as(
            'edits_today',
          ),
          sql<number>`(select coalesce(sum(p.amount_paise), 0) from sales.bill_payments p
            join sales.bills b on b.id = p.bill_id
            where b.cashier_id = c.id and p.direction = 'refund'
              and p.business_date = ${q.today})::bigint`.as('refunded_today_paise'),
        ])
        .orderBy('c.code');
      if (q.code !== undefined) query = query.where('c.code', '=', q.code);
      return query.execute();
    },

    /** True when another counter has this name, in any case (E15). */
    async terminalNamed(db: Database, name: string, exceptId?: number): Promise<boolean> {
      let query = db
        .selectFrom('staff.terminals')
        .select('id')
        .where(sql<string>`lower(name)`, '=', name.toLowerCase());
      if (exceptId !== undefined) query = query.where('id', '<>', exceptId);
      return (await query.executeTakeFirst()) !== undefined;
    },

    insertTerminal: (
      db: Database,
      t: { code: string; name: string; location: string; deviceLabel: string },
    ) =>
      db
        .insertInto('staff.terminals')
        .values({ code: t.code, name: t.name, location: t.location, device_label: t.deviceLabel })
        .returning('id')
        .executeTakeFirstOrThrow(),

    /** A counter's control fields, locked for a change (04 §D.5). */
    lockTerminalRow: (db: Database, code: string) =>
      db
        .selectFrom('staff.terminals as t')
        .leftJoin('staff.cashiers as c', 'c.id', 't.assigned_cashier_id')
        .select([
          't.id',
          't.code',
          't.name',
          't.location',
          't.device_label',
          't.printer_width_mm',
          't.locked',
          't.assigned_cashier_id',
          't.updated_at',
          'c.code as assigned_code',
        ])
        .where('t.code', '=', code)
        .forUpdate('t')
        .executeTakeFirst(),

    findTerminalId: (db: Database, code: string) =>
      db.selectFrom('staff.terminals').select('id').where('code', '=', code).executeTakeFirst(),

    /** Locks counters in ascending id (04 §D.5). */
    async lockTerminalIds(db: Database, ids: readonly number[]): Promise<void> {
      if (ids.length === 0) return;
      await db
        .selectFrom('staff.terminals')
        .select('id')
        .where('id', 'in', ids)
        .orderBy('id')
        .forUpdate()
        .execute();
    },

    async updateTerminal(
      db: Database,
      id: number,
      set: {
        name?: string;
        location?: string;
        device_label?: string;
        printer_width_mm?: number;
        locked?: boolean;
        assigned_cashier_id?: number | null;
        bumpSessionEpoch?: boolean;
        bumpDeviceEpoch?: boolean;
      },
    ): Promise<void> {
      const { bumpSessionEpoch, bumpDeviceEpoch, ...columns } = set;
      await db
        .updateTable('staff.terminals')
        .set({
          ...columns,
          ...(bumpSessionEpoch === true && { session_epoch: sql`session_epoch + 1` }),
          ...(bumpDeviceEpoch === true && { device_epoch: sql`device_epoch + 1` }),
        })
        .where('id', '=', id)
        .execute();
    },

    /** Counters where this cashier has an open session (06 §E.3), with their control fields. */
    signedInTerminalsOf: (db: Database, cashierId: number) =>
      db
        .selectFrom('sales.terminal_live_status as v')
        .innerJoin('staff.terminals as t', 't.id', 'v.terminal_id')
        .leftJoin('staff.cashiers as ac', 'ac.id', 't.assigned_cashier_id')
        .select(['t.id', 't.code', 't.locked', 'ac.code as assigned_code'])
        .where('v.cashier_id', '=', cashierId)
        .execute(),

    /** The counter assigned to this cashier (at most one: `terminals_assigned_cashier_uidx`). */
    assignedTerminalOf: (db: Database, cashierId: number) =>
      db
        .selectFrom('staff.terminals')
        .select(['id', 'code', 'locked'])
        .where('assigned_cashier_id', '=', cashierId)
        .executeTakeFirst(),

    /** The cashier signed in on a counter now, for the sign-out line of the feed. */
    signedInCashierOn: (db: Database, terminalId: number) =>
      db
        .selectFrom('sales.terminal_live_status as v')
        .innerJoin('staff.cashiers as c', 'c.id', 'v.cashier_id')
        .select(['c.short_name'])
        .where('v.terminal_id', '=', terminalId)
        .executeTakeFirst(),

    /** A cashier by code with what #71, #78 and #80 check. */
    findCashier: (db: Database, code: string) =>
      db
        .selectFrom('staff.cashiers')
        .select(['id', 'code', 'name', 'short_name', 'active'])
        .where('code', '=', code)
        .executeTakeFirst(),

    lockCashierRow: (db: Database, code: string) =>
      db
        .selectFrom('staff.cashiers')
        .select(['id', 'code', 'name', 'active', 'employee_id'])
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst(),

    /** An employee by code, locked: #78 links the new login to them (04 §D.5 employees first). */
    lockEmployee: (db: Database, code: string) =>
      db
        .selectFrom('staff.employees as e')
        .select([
          'e.id',
          'e.code',
          'e.name',
          'e.mobile',
          'e.status',
          sql<boolean>`exists (select 1 from staff.cashiers c where c.employee_id = e.id)`.as(
            'has_login',
          ),
        ])
        .where('e.code', '=', code)
        .forUpdate('e')
        .executeTakeFirst(),

    /** Takes the cashier off every counter; returns the counters changed, by code. */
    clearAssignments: (db: Database, cashierId: number) =>
      db
        .updateTable('staff.terminals')
        .set({ assigned_cashier_id: null })
        .where('assigned_cashier_id', '=', cashierId)
        .returning(['code', 'locked'])
        .execute(),
  };
}

export type PosAdminRepository = ReturnType<typeof createPosAdminRepository>;
